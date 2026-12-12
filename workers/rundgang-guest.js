const cookieName = "__Host-tracacon-tour";
const encoder = new TextEncoder();
const lifetime = 86_400;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const stop = status => new Response(null, { status, headers });

function findToken(request) {
  return (request.headers.get("Cookie") ?? "").match(
    /(?:^|;\s*)__Host-tracacon-tour=([a-f0-9-]{36})\.(\d{10})\.([a-f0-9]{64})(?:;|$)/
  );
}

async function keyFor(env) {
  const secret = env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  const scoped = await crypto.subtle.digest("SHA-256", encoder.encode("tracacon-public-tour-v1:"+secret));
  return crypto.subtle.importKey("raw", scoped, {name:"HMAC",hash:"SHA-256"}, false, ["sign","verify"]);
}

export async function tourGuest(request, env) {
  const match = findToken(request);
  if (!match) return null;
  const [, id, exp, hex] = match;
  const now = Math.floor(Date.now()/1000);
  if (+exp <= now || +exp > now+lifetime) return null;
  const key = await keyFor(env);
  if (!key) return null;
  const bytes = Uint8Array.from(hex.match(/../g), item => parseInt(item,16));
  return await crypto.subtle.verify("HMAC",key,bytes,encoder.encode(id+"."+exp)) ? id : null;
}

export async function limitedGuestNetwork(request, env) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip || !env.RL_RUNDGANG_JOIN) return false;
  return !(await env.RL_RUNDGANG_JOIN.limit({key:ip})).success;
}

export async function issueTourGuest(request, env) {
  if (request.method !== "POST") return stop(405);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return stop(403);
  const known = await tourGuest(request,env);
  if (known) return Response.json({ id:known },{headers});
  if (await limitedGuestNetwork(request,env)) return stop(429);
  const key = await keyFor(env);
  if (!key) return stop(503);
  const id = crypto.randomUUID();
  const value = id+"."+(Math.floor(Date.now()/1000)+lifetime);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(value)));
  const hex = [...signature].map(byte=>byte.toString(16).padStart(2,"0")).join("");
  return Response.json({id},{headers:{
    ...headers,
    "Set-Cookie": cookieName+"="+value+"."+hex+"; Path=/; Max-Age="+lifetime+"; Secure; HttpOnly; SameSite=Strict",
  }});
}
