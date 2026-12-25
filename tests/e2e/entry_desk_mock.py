"""Tiny entry fixture for browser wiring; state rules are tested against SQL separately."""
import sys
import threading
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer

from mock_supabase import Handler, is_team, now_iso


class EntryHandler(Handler):
    queues = {}
    lock = threading.Lock()
    times = {}

    def rpc_inner(self, name, data):
        if name == "entry_times_get":
            return self.send(200, self.times.get(data["p_event"]))
        if name == "entry_times_save":
            user = self.me()
            if not user or not is_team(user["id"]):
                return self.send(403, {"code": "42501", "message": "forbidden"})
            self.times[data["p_event"]] = {k: data["p_" + k] for k in ("early", "regular", "late", "ends")}
            return self.send(200, {"times": self.times[data["p_event"]]})
        if name not in ("entry_status_v3", "entry_command_v3", "entry_ticket_ready"):
            return super().rpc_inner(name, data)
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
            number = {"number": queue["issued"]} if data.get("p_action") == "issue" else {}
            return self.send(200, {"state": state} | number if name == "entry_command_v3" else state)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), EntryHandler).serve_forever()
