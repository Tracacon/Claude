// WebSocket-Upgrades enden hier, nicht in der Next.js-Antwort.
import next from "./.open-next/worker.js";
import { routeTour } from "./workers/rundgang-entry.js";
export { RundgangRaum } from "./workers/rundgang-room.js";
export { RundgangFotoKontingent } from "./workers/rundgang-photo-quota.js";

const handler = {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith("/rundgang-das-k/") && env.RUNDGANG_TEST === "1") {
      const file = await env.ASSETS.fetch(request);
      if (file.redirected || file.status !== 200 || !file.headers.get("Content-Type")?.includes("text/html")) return file;
      const out = new Response(file.body, file);
      out.headers.set("Cache-Control", "private, no-store");
      out.headers.set("Referrer-Policy", "no-referrer");
      out.headers.set("X-Content-Type-Options", "nosniff");
      out.headers.set("X-Frame-Options", "SAMEORIGIN");
      out.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
      out.headers.set("Content-Security-Policy", "default-src 'self'; connect-src 'self' wss:; img-src 'self' data: blob: https://www.tracacon.de/web/image/; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; form-action 'self'; base-uri 'none'");
      return out;
    }
    return routeTour(request, env, (r) => next.fetch(r, env, ctx));
  },
};
export default handler;
