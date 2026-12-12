import { issueTourGuest, tourGuest } from "./rundgang-guest.js";

const room = /^\/api\/rundgang\/raum\/(besucher-das-k|team-das-k|[0-9a-f]{24})(\/meldungen)?$/;
const privateHeaders = { "Cache-Control": "private, no-store" };
const stop = status => new Response(null, { status, headers: privateHeaders });

export async function routeTour(request, env, app) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/rundgang-das-k/") && env.RUNDGANG_TEST !== "1") return stop(404);
  if (url.pathname === "/api/rundgang/gast") {
    if (env.RUNDGANG_TEST !== "1" || !env.RUNDGANG_RAUM) return stop(404);
    return issueTourGuest(request, env);
  }
  const target = room.exec(url.pathname);
  if (!target) return app(request);
  if (env.RUNDGANG_TEST !== "1" || !env.RUNDGANG_RAUM) return stop(404);
  if (request.method !== "GET") return stop(405);
  const reports = Boolean(target[2]);
  if (!reports) {
    if (request.headers.get("Origin") !== url.origin) return stop(403);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return stop(426);
  }
  const publicRoom = target[1] === "besucher-das-k";
  let id, safeName;
  if (publicRoom && !reports) {
    id = await tourGuest(request,env);
    if (!id) return stop(401);
    // A verified guest reconnects independently of everyone on the same Wi-Fi.
    if (env.RL_RUNDGANG_CONNECT && !(await env.RL_RUNDGANG_CONNECT.limit({key:id})).success) return stop(429);
    safeName = "Gast " + id.slice(0,6).toUpperCase();
  } else {
    const cookie = request.headers.get("Cookie");
    if (!cookie) return stop(401);
    const auth = await app(new Request(new URL("/api/rundgang/zugang", url), { headers: { Cookie: cookie } }));
    if (!auth.ok) return stop(auth.status === 401 || auth.status === 403 ? auth.status : 503);
    const { id:profileId, nickname, role } = await auth.json();
    if (typeof profileId !== "string" || !/^[0-9a-f-]{36}$/i.test(profileId) ||
        typeof nickname !== "string" || !nickname.trim() ||
        (reports ? role !== "admin" : role !== "team" && role !== "admin")) return stop(403);
    id = profileId;
    safeName = nickname.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 40);
    if (!safeName) return stop(403);
  }
  const headers = { "X-Tour-User": id, "X-Tour-Name": encodeURIComponent(safeName) };
  if (!reports) headers.Upgrade = "websocket";
  if (publicRoom) headers["X-Tour-Public"] = "1";
  return env.RUNDGANG_RAUM.getByName("das-k:"+target[1]).fetch(
    new Request(reports?"https://room.internal/meldungen":"https://room.internal/connect",{ headers }),
  );
}
