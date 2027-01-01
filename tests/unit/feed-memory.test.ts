import { describe, expect, it } from "vitest";
import { clearFeed, dropGone, forgetPost, mergeStream, readFeed, rememberFeed, restoreFeed } from "@/lib/feed-memory";
import type { FeedItem, PostItem } from "@/lib/feed-shared";

const post = (n: number) => ({ type: "post", id: `p${n}`, sort_at: `2027-01-01T10:${String(59 - n).padStart(2, "0")}:00Z` }) as FeedItem;
const posts = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => post(from + i));
const memory = { viewer: "a", items: posts(0, 16), done: true, at: 1000 };
const ids = (x: ReturnType<typeof restoreFeed>) => x?.items.map((i) => i.id);

describe("Feed nach dem Zurückgehen", () => {
  it("behält nachgeladene Beiträge hinter der frischen ersten Seite", () => {
    const back = restoreFeed(posts(0, 8), memory, "a", 2000);
    expect(ids(back)).toEqual(posts(0, 16).map((x) => x.id));
    expect(back?.done).toBe(true);
  });
  it("lässt inzwischen gelöschte Beiträge der ersten Seite weg", () => {
    const fresh = [...posts(0, 3), ...posts(4, 9)];
    expect(ids(restoreFeed(fresh, memory, "a", 2000))).toEqual([...fresh, ...posts(9, 16)].map((x) => x.id));
  });
  it("zeigt einen gelöschten, nachgeladenen Beitrag nicht wieder", () => {
    rememberFeed(memory);
    forgetPost("p12");
    expect(ids(restoreFeed(posts(0, 8), readFeed(), "a", 2000))).toEqual(posts(0, 16).map((x) => x.id).filter((id) => id !== "p12"));
  });
  it("vergisst alles beim Kontowechsel", () => {
    rememberFeed(memory);
    clearFeed();
    expect(readFeed()).toBeNull();
  });
  it("nimmt beim Abgleich verschwundene ältere Beiträge heraus und lässt Ungeprüftes stehen", () => {
    const fresh = posts(8, 12).filter((x) => x.id !== "p9");
    const left = dropGone(posts(0, 16), fresh, post(7).sort_at, post(11).sort_at).map((x) => x.id);
    expect(left).toEqual(posts(0, 16).map((x) => x.id).filter((id) => id !== "p9"));
    expect(dropGone(posts(0, 16), fresh, post(7).sort_at, null).map((x) => x.id)).toEqual([...posts(0, 8), ...fresh].map((x) => x.id));
  });
  it("frischt den Beitragsstrom auf, ohne Nachgeladenes oder die Warteschlange zu verlieren", () => {
    const p = (from: number, to: number) => posts(from, to) as PostItem[];
    const next = mergeStream(p(0, 2), ["p2", "p4", "p5", "p6"], p(0, 5)); // p3 wurde gelöscht
    expect(next.items.map((x) => x.id)).toEqual(["p0", "p1", "p2", "p4"]);
    expect(next.queue).toEqual(["p5", "p6"]);
  });
  it("zeigt nichts von einem anderen Konto, nichts Altes und keine Lücke", () => {
    expect(restoreFeed(posts(0, 8), memory, "b", 2000)).toBeNull();
    expect(restoreFeed(posts(0, 8), memory, "a", 1000 + 31 * 60_000)).toBeNull();
    expect(restoreFeed(posts(-9, -1), memory, "a", 2000)).toBeNull();
    expect(restoreFeed([], memory, "a", 2000)).toBeNull();
    expect(restoreFeed(posts(0, 8), null, "a", 2000)).toBeNull();
  });
});
