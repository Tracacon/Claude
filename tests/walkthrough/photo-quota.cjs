/* eslint-disable @typescript-eslint/no-require-imports -- standalone Node test runner */
/* Local runtime test for atomic quota reservations, with no Cloudflare account. */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");

(async () => {
  const script = readFileSync(join(__dirname, "../../workers/rundgang-photo-quota.js"), "utf8") + `
    export default { async fetch(request, env) {
      const account = new URL(request.url).pathname.slice(1);
      const accepted = await env.QUOTA.get(env.QUOTA.idFromName("fotofiguren")).reserve(account);
      return new Response(null, {status: accepted ? 204 : 429});
    } };
  `;
  const mf = new Miniflare((convertV4MiniflareOptions ?? (x => x))({ modules: true, script, compatibilityDate: "2026-11-01",
    durableObjects: { QUOTA: { className: "RundgangFotoKontingent", useSQLite: true } } }));
  try {
    const attempt = account => mf.dispatchFetch("https://example.test/" + account).then(r => r.status);
    const passed = statuses => statuses.filter(s => s === 204).length;
    assert.equal(passed(await Promise.all(Array.from({ length: 40 }, () => attempt("same")))), 30);
    assert.equal(passed(await Promise.all(Array.from({ length: 120 }, (_, i) => attempt("user" + i)))), 70);
    assert.equal(await attempt("one-more"), 429);
    console.log("Tageskontingent: atomar bei parallelen Anfragen, 30 je Konto, 100 insgesamt.");
  } finally { await mf.dispose(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
