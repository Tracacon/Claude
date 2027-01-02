"""Tiny entry fixture for browser wiring; state rules are tested against SQL separately."""
import sys
import threading
import uuid
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer

from mock_supabase import Handler, is_team, now_iso, profiles


class EntryHandler(Handler):
    queues = {}
    lock = threading.Lock()
    times = {}
    figures = {}

    def figure_rpc(self, name, data):
        """Figuren auf dem Monitor; die echten Regeln prüft tests/db/monitorfiguren.test.ts."""
        user = self.me()
        team = bool(user and is_team(user["id"]))
        if name == "monitor_figures_shown":
            return self.send(200, [{"id": f["id"], "name": f["name"]} for f in self.figures.values() if team and f["status"] == "approved"])
        if name in ("monitor_figure_picture", "monitor_figure_picture_display"):
            found = next((f for f in self.figures.values() if f["id"] == data["p_figure"]), None)
            return self.send(200, found["picture"] if found and team and (name == "monitor_figure_picture" or found["status"] == "approved") else None)
        if not user:
            return self.send(401, {"code": "28000", "message": "not_authenticated"})
        if name in ("monitor_figures_team", "monitor_figure_review") and not team:
            return self.send(403, {"code": "42501", "message": "forbidden"})
        if name == "monitor_figures_team":
            return self.send(200, [{"id": f["id"], "name": f["name"], "status": f["status"], "event": "Messe Kornwestheim", "consent_at": now_iso()} for f in self.figures.values()])
        if name == "monitor_figure_review":
            for f in self.figures.values():
                if f["id"] == data["p_figure"]:
                    f["status"] = "approved" if data["p_approve"] else "rejected"
            return self.send(200, True)
        if name == "monitor_figure_submit":
            self.figures[user["id"]] = {"id": str(uuid.uuid4()), "name": "ParkTeam", "picture": data["p_picture"], "status": "pending"}
        elif name == "monitor_figure_withdraw":
            self.figures.pop(user["id"], None)
        mine = self.figures.get(user["id"])
        return self.send(200, mine and mine["status"])

    reasons = {}
    halls = {}

    def extra_rpc(self, name, data):
        """Grund der Einlasspause und Hallenzähler mit Zählstellen (wie 20261225230000_hallenzaehler_stationen.sql)"""
        user = self.me()
        if not user or not is_team(user["id"]):
            return self.send(403, {"code": "42501", "message": "forbidden"})
        key = (data["p_event"], data["p_rehearsal"])
        if name == "entry_reason_set":
            self.reasons[key] = data["p_reason"]
            return self.send(200, {"reason": data["p_reason"]})
        hall = self.halls.setdefault(key, dict(capacity=None, correction=0, ticks=[], scans=[], counters={}))
        uid = user["id"]
        now = datetime.now(timezone.utc)

        def raw():
            return (hall["scans"][-1]["scanned"] if hall["scans"] else 0) + sum(d if st == "band" else -d for _, st, d in hall["ticks"])
        if name == "entry_hall_join":
            if data["p_station"]: hall["counters"][uid] = dict(station=data["p_station"], seen=now)
            else: hall["counters"].pop(uid, None)
        elif name in ("entry_hall_tick", "entry_hall_change"):
            st, d = (data["p_station"], data["p_delta"]) if name == "entry_hall_tick" else ("band" if data["p_delta"] > 0 else "out", abs(data["p_delta"]))
            hall["ticks"].append((uid, st, d)); hall["counters"][uid] = dict(station=st, seen=now)
        elif name == "entry_hall_tick_many":
            st = data["p_station"]
            ops = hall.setdefault("ops", set())
            for op in data["p_ops"]:
                k = (uid, op["op"])
                if k not in ops:
                    ops.add(k)
                    hall["ticks"].append((uid, st, op["delta"]))
            hall["counters"][uid] = dict(station=st, seen=now)
        elif name == "entry_hall_scan":
            hall["scans"].append(dict(scanned=data["p_scanned"], at=now_iso(), by=profiles[uid]["nickname"], user=uid))
        elif name == "entry_hall_set":
            if profiles[uid]["role"] != "admin": return self.send(403, {"code": "42501", "message": "forbidden"})
            same = data["p_inside"] is None or data["p_inside"] == max(0, raw() + hall["correction"])
            fresh = hall["scans"] and (now - datetime.fromisoformat(hall["scans"][-1]["at"].replace("Z", "+00:00"))).total_seconds() < 600
            if not same and not fresh: return self.send(200, {"error": "scan_old"})
            hall["capacity"] = data["p_capacity"]
            if not same: hall["correction"] = data["p_inside"] - raw()
        ids = list(dict.fromkeys([*hall["counters"], *(u for u, _, _ in hall["ticks"])]))
        people = sorted([dict(id=u, name=profiles[u]["nickname"], station=hall["counters"].get(u, {}).get("station"),
                              active=u in hall["counters"] and (now - hall["counters"][u]["seen"]).total_seconds() < 45,
                              band=sum(d for x, st, d in hall["ticks"] if x == u and st == "band"),
                              out=sum(d for x, st, d in hall["ticks"] if x == u and st == "out")) for u in ids], key=lambda p: p["name"])
        last = hall["scans"][-1] if hall["scans"] else None
        return self.send(200, dict(inside=max(0, raw() + hall["correction"]), capacity=hall["capacity"], at=now_iso(),
                                   scanned=last and last["scanned"], scannedAt=last and last["at"], scannedBy=last and last["by"],
                                   band=sum(d for _, st, d in hall["ticks"] if st == "band"), out=sum(d for _, st, d in hall["ticks"] if st == "out"),
                                   correction=hall["correction"], paidWait=0, sold=getattr(self, "sold_persons", lambda k: 0)(key), people=people,
                                   scans=[dict(scanned=x["scanned"], at=x["at"], by=x["by"]) for x in reversed(hall["scans"][-5:])],
                                   me=uid, mine=hall["counters"].get(uid, {}).get("station"), serverNow=now_iso()))

    def rpc_inner(self, name, data):
        if name.startswith("monitor_remote_"): return self.send(404, {"code":"PGRST202","message":"Optional migration missing"})
        if name.startswith("monitor_figure"):
            return self.figure_rpc(name, data)
        if name == "entry_times_get":
            return self.send(200, self.times.get(data["p_event"]))
        if name == "entry_times_save":
            user = self.me()
            if not user or not is_team(user["id"]):
                return self.send(403, {"code": "42501", "message": "forbidden"})
            self.times[data["p_event"]] = {k: data["p_" + k] for k in ("early", "regular", "late", "ends")}
            return self.send(200, {"times": self.times[data["p_event"]]})
        if name in ("entry_reason_set", "entry_hall_get", "entry_hall_change", "entry_hall_set", "entry_hall_join", "entry_hall_tick", "entry_hall_tick_many", "entry_hall_scan"):
            return self.extra_rpc(name, data)
        # v4 = v3 mit dem Grund der Einlasspause
        reason = name == "entry_status_v4"
        if reason:
            name = "entry_status_v3"
        if name not in ("entry_status_v3", "entry_command_v3", "entry_ticket_ready"):
            return super().rpc_inner(name, data)
        if reason and not data["p_desk"]:
            self.with_reason = (data["p_event"], data.get("p_rehearsal", False))
        team_view = data.get("p_team", False)
        probe = data.get("p_rehearsal", False)
        desk = data["p_desk"]
        user = self.me()
        if (probe or team_view or name == "entry_command_v3") and (not user or not is_team(user["id"])):
            return self.send(403, {"code": "42501", "message": "forbidden"})
        key = (data["p_event"], probe, desk)
        with self.lock:
            queue = self.queues.setdefault(key, dict(closed=False, calledThrough=2 if desk else 0,
                                                    lastCallFrom=1 if desk else 0, revision=1,
                                                    completed=set(), missing=set(), replacements=0,
                                                    issued=4 if desk else 0, stop=None, minutes=0, delta=0))
            if name == "entry_ticket_ready":
                number = data["p_number"]
                return self.send(200, 1 <= number <= queue["calledThrough"] and not queue["closed"]
                                 and number not in (queue["completed"] | queue["missing"]))
            if name == "entry_command_v3":
                action, number = data["p_action"], data["p_value"]
                if action == "admit":
                    queue["completed"].add(number)
                elif action == "miss":
                    queue["missing"].add(number)
                elif action == "call":
                    assert data["p_revision"] == queue["revision"]
                    queue["lastCallFrom"] = queue["calledThrough"] + 1
                    queue["calledThrough"] += number
                    queue["replacements"] += min(len(queue["missing"]) - queue["replacements"], number)
                elif action in ("hold", "release"):
                    queue["hold"] = action == "hold"
                elif action == "close":
                    queue["closed"] = True
                elif action == "stop":
                    queue.update(stop=datetime.now(timezone.utc) + timedelta(minutes=number), minutes=number, delta=0)
                elif action == "adjust":
                    queue.update(stop=queue["stop"] + timedelta(minutes=number), minutes=queue["minutes"] + number, delta=number)
                elif action == "open":
                    queue.update(stop=None, closed=False)
                elif action == "issue":
                    queue["issued"] += 1
                else:
                    return self.send(200, {"error": "invalid"})
                queue["revision"] += 1
            state = {k: queue[k] for k in ("closed", "calledThrough", "lastCallFrom", "revision")} | dict(
                serverNow=now_iso(), stopUntil="9999-12-31T00:00:00Z" if queue.get("hold") else queue["stop"] and queue["stop"].isoformat(), capacityHold=queue.get("hold", False), initialSeconds=queue["minutes"] * 60, adjustmentMinutes=queue["delta"],
                hasQueue=not queue["closed"] and queue["issued"] > len(queue["completed"]) + len(queue["missing"]))
            if team_view or name == "entry_command_v3":
                state |= dict(issued=queue["issued"], firstBatch=0, admitted=len(queue["completed"]),
                              missed=len(queue["missing"]), replacementSlots=len(queue["missing"]) - queue["replacements"],
                              waitingAtDoor=sorted(set(range(1, queue["calledThrough"] + 1)) - queue["completed"] - queue["missing"]))
            if getattr(self, "with_reason", None) == (data["p_event"], probe) and name == "entry_status_v3":
                state["pauseReason"] = self.reasons.get((data["p_event"], probe))
                self.with_reason = None
            number = {"number": queue["issued"]} if data.get("p_action") == "issue" else {}
            return self.send(200, {"state": state} | number if name == "entry_command_v3" else state)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), EntryHandler).serve_forever()
