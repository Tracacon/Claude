// WebSocket-Upgrades enden hier, nicht in der Next.js-Antwort.
import next from "./.open-next/worker.js";
import { routeTour } from "./workers/rundgang-entry.js";
export { RundgangRaum } from "./workers/rundgang-room.js";

const handler = {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith("/rundgang-das-k/") && env.RUNDGANG_TEST === "1") {
      if (new URL(request.url).pathname.endsWith(".html")) {
        const cookie = request.headers.get("Cookie");
        if (!cookie) return new Response(null, {status:401,headers:{"Cache-Control":"private, no-store"}});
        const entry = await next.fetch(new Request(new URL("/api/rundgang/zugang",request.url),{headers:{Cookie:cookie}}),env,ctx);
        if (!entry.ok) return new Response(null, {status:entry.status===403?403:401,headers:{"Cache-Control":"private, no-store"}});
      }
      const file = await env.ASSETS.fetch(request);
      if (file.redirected || file.status !== 200 || !file.headers.get("Content-Type")?.includes("text/html")) return file;
      const out = new Response(file.body, file);
      out.headers.set("Cache-Control", "private, no-store");
      out.headers.set("Referrer-Policy", "no-referrer");
      out.headers.set("X-Content-Type-Options", "nosniff");
      out.headers.set("X-Frame-Options", "SAMEORIGIN");
      out.headers.set("Content-Security-Policy", "default-src 'self'; connect-src 'self' wss:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; form-action 'self'; base-uri 'none'");
      return out;
    }
    return routeTour(request, env, (r) => next.fetch(r, env, ctx));
  },
};
export default handler;
