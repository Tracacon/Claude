import { createHash } from "node:crypto";
const info = async (u) => { try { const r = await fetch(u); const b = Buffer.from(await r.arrayBuffer()); return `${r.status} ${r.headers.get("content-type")} ${b.length} ${createHash("md5").update(b).digest("hex").slice(0, 10)}`; } catch (e) { return String(e).slice(0, 60); } };
const head = async (u, m) => { try { const r = await fetch(u, { method: m, headers: m === "GET" ? { Range: "bytes=0-1023" } : {} }); return `${m} ${r.status} ${r.headers.get("content-type")} len=${r.headers.get("content-length")}`; } catch (e) { return String(e).slice(0, 60); } };
for (const u of [
  "https://images.scrydex.com/pokemon/zzz-999/large", "https://images.scrydex.com/pokemon/base1-999/large", "https://images.scrydex.com/pokemon/qqq/large",
  "https://images.scrydex.com/pokemon/hstk1-1/large", "https://images.scrydex.com/pokemon/tk-hs-r-1/large",
  "https://images.scrydex.com/pokemon/mcd23-1/large", "https://images.scrydex.com/pokemon/base1-4/large", "https://images.scrydex.com/pokemon/sm75-1/large",
]) console.log("INFO", await info(u), u, "|", await head(u, "HEAD"), "|", await head(u, "GET"));
