// Sammlungswert: Privatsphäre, private Binder, eigener Schätzwert, Cache und Verlauf (20261221090000_sammlungswert.sql)
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

type ValuationPayload = {
  allowed: boolean;
  is_owner: boolean;
  public_enabled: boolean | null;
  items: {
    id: string;
    title: string;
    binder_id: string | null;
    estimated_value_cents: number | null;
    card_ref: string | null;
    cache: { normal_trend_cents: number | null; normal_low_cents: number | null } | null;
  }[];
  public_summary: {
    total_cents: number;
    total_cards: number;
    valued_cards: number;
    unvalued_cards: number;
    unvalued_items: number;
    by_binder: { binder_id: string | null; total_cents: number; card_count: number; valued_cards: number }[];
  } | null;
};

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(231); // öffentliches Profil
const ben = uid(232); // anderer Nutzer
const cem = uid(233); // privates Profil (nur Follower)

async function createListing(user: string, p: Record<string, unknown>) {
  const r = await t.as<{ create_listing: string }>(user, "select public.create_listing($1::jsonb)", [JSON.stringify(p)]);
  return r.rows[0].create_listing;
}

async function createBinder(user: string, name: string, visibility: "public" | "followers" | "private") {
  const r = await t.as<{ save_binder: string }>(user, "select public.save_binder(null, $1, 'blue', $2, 'none')", [name, visibility]);
  return r.rows[0].save_binder;
}

async function getValuation(viewer: string | null, nickname: string): Promise<ValuationPayload> {
  const r = await t.as<{ get_collection_valuation_data: ValuationPayload }>(
    viewer,
    "select public.get_collection_valuation_data($1)",
    [nickname],
  );
  return r.rows[0].get_collection_valuation_data;
}

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "AnaWert");
  await t.member(ben, "BenWert");
  await t.member(cem, "CemWert");
  await t.as(cem, "select public.update_privacy('followers', false)");
});

describe("Sammlungswert in der Datenbank (Paket B)", () => {
  let publicCardId: string;
  let privateCardId: string;
  let privateBinderId: string;

  it("ist standardmäßig strikt privat: Eigentümer sieht alles, Besucher und andere Mitglieder bekommen keine Daten", async () => {
    const publicBinderId = await createBinder(ana, "Öffentlich", "public");
    privateBinderId = await createBinder(ana, "Tresor", "private");

    const scanned = await t.as<{ ids: string[] }>(
      ana,
      "select public.add_scanned_cards($1, $2::jsonb) as ids",
      [
        publicBinderId,
        JSON.stringify([{
          card_ref: "tcgdex:sv03.5-054",
          card_name: "Enton",
          card_name_en: "Psyduck",
          card_set: "151",
          card_number: "054/165",
          card_language: "de",
          variant: "normal",
          condition: "near_mint",
          quantity: 1,
        }]),
      ],
    );
    publicCardId = scanned.rows[0].ids[0];

    privateCardId = await createListing(ana, {
      title: "Geheimes Glurak PSA 10",
      tcg: "pokemon",
      kind: "slab",
      offer: "trade",
      handover_event: true,
      status: "collection",
      quantity: 1,
      photos: [],
    });
    await t.as(ana, "select public.set_listing_binder($1, $2, null)", [privateCardId, privateBinderId]);

    const ownerView = await getValuation(ana, "AnaWert");
    expect(ownerView.allowed).toBe(true);
    expect(ownerView.is_owner).toBe(true);
    expect(ownerView.public_enabled).toBe(false);
    expect(ownerView.items.map((x) => x.id)).toEqual(expect.arrayContaining([publicCardId, privateCardId]));

    // Fremde Mitglieder und Gäste erhalten strikt allowed=false und keinerlei Daten
    expect(await getValuation(ben, "AnaWert")).toEqual({ allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null });
    expect(await getValuation(null, "AnaWert")).toEqual({ allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null });
  });

  it("speichert eigenen Schätzwert nur für eigene Karten und validiert Grenzen", async () => {
    await t.as(ana, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 45000]);
    const ownerView = await getValuation(ana, "AnaWert");
    expect(ownerView.items.find((x) => x.id === privateCardId)?.estimated_value_cents).toBe(45000);

    // Fremder Nutzer darf fremde Karte nicht bewerten
    await expect(t.as(ben, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 100])).rejects.toThrow();
    // Ungültige Werte werden abgewiesen
    await expect(t.as(ana, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 0])).rejects.toThrow();
    await expect(t.as(ana, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 10000001])).rejects.toThrow();

    // null löscht den Schätzwert wieder sauber
    await t.as(ana, "select public.set_listing_estimated_value($1, null)", [privateCardId]);
    expect((await getValuation(ana, "AnaWert")).items.find((x) => x.id === privateCardId)?.estimated_value_cents).toBeNull();
    // Für die nächsten Tests wieder setzen
    await t.as(ana, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 45000]);
  });

  it("cacht Tagespreise nur für eigene Karten-Referenzen und liefert sie mit aus", async () => {
    await t.as(
      ana,
      "select public.upsert_card_price_cache($1, $2, $3, $4, $5, $6, $7, null, null, null, null, null, now())",
      ["tcgdex:sv03.5-054", 733555, 800, 820, 790, 750, 20],
    );
    const ownerView = await getValuation(ana, "AnaWert");
    const enton = ownerView.items.find((x) => x.id === publicCardId);
    expect(enton?.cache?.normal_trend_cents).toBe(800);
    expect(enton?.cache?.normal_low_cents).toBe(20);

    // Fremder Nutzer ohne diese Karte im Besitz darf keinen Cache-Eintrag schreiben
    await expect(
      t.as(
        ben,
        "select public.upsert_card_price_cache($1, $2, $3, null, null, null, null, null, null, null, null, null, now())",
        ["tcgdex:sv03.5-054", 733555, 1, ],
      ),
    ).rejects.toThrow();
  });

  it("schließt private Binder und Einzelwerte selbst bei öffentlichem Schalter strikt aus und respektiert private Profile", async () => {
    await t.as(ana, "select public.set_collection_value_visibility(true)");

    const guestView = await getValuation(null, "AnaWert");
    expect(guestView.allowed).toBe(true);
    expect(guestView.is_owner).toBe(false);
    expect(guestView.public_enabled).toBeNull();
    // Für Nicht-Eigentümer gibt es keinerlei Einzelkarten / Einzelwerte im RPC-Payload!
    expect(guestView.items).toEqual([]);
    // Nur die öffentliche Enton-Karte (800 Cent) zählt – der private Binder „Tresor“ (45000 Cent) niemals!
    expect(guestView.public_summary?.total_cents).toBe(800);
    expect(guestView.public_summary?.total_cards).toBe(1);
    expect(guestView.public_summary?.valued_cards).toBe(1);
    expect(guestView.public_summary?.by_binder.map((b) => b.binder_id)).not.toContain(privateBinderId);

    const otherMemberView = await getValuation(ben, "AnaWert");
    expect(otherMemberView.items).toEqual([]);
    expect(otherMemberView.public_summary?.total_cents).toBe(800);

    // Schalter wieder aus → Zugriff sofort ohne Umgehung gesperrt
    await t.as(ana, "select public.set_collection_value_visibility(false)");
    expect(await getValuation(null, "AnaWert")).toEqual({ allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null });

    // Privates Profil (Cem): selbst mit show_collection_value=true sehen Nicht-Follower nichts
    await createListing(cem, {
      title: "Cems Karte",
      tcg: "pokemon",
      kind: "single",
      offer: "trade",
      handover_event: true,
      status: "collection",
      quantity: 1,
      photos: [],
    });
    await t.as(cem, "select public.set_collection_value_visibility(true)");
    expect(await getValuation(ben, "CemWert")).toEqual({ allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null });
    expect((await getValuation(cem, "CemWert")).items.length).toBe(1);
  });

  it("hält den Tagesverlauf strikt privat (nur Eigentümer) und aktualisiert denselben Tag per UPSERT", async () => {
    await t.as(ana, "select public.record_collection_value_snapshot($1, $2, $3)", [45800, 2, 2]);
    await t.as(ana, "select public.record_collection_value_snapshot($1, $2, $3)", [46200, 2, 2]);

    const anaHistory = await t.as<{ total_cents: string; valued_count: number; card_count: number }>(
      ana,
      "select total_cents, valued_count, card_count from public.my_collection_value_history(365)",
    );
    expect(anaHistory.rows).toHaveLength(1);
    expect(Number(anaHistory.rows[0].total_cents)).toBe(46200);

    // Ben sieht niemals Anas Verlauf (auch nicht bei show_collection_value = true)
    const benHistory = await t.as(ben, "select * from public.my_collection_value_history(365)");
    expect(benHistory.rows).toEqual([]);

    // Gäste dürfen die Verlaufs-RPC gar nicht ausführen
    await expect(t.as(null, "select * from public.my_collection_value_history(365)")).rejects.toThrow();

    // Direkter Tabellenzugriff ist komplett gesperrt
    await expect(t.as(ben, "select * from public.collection_value_history")).rejects.toThrow();
    await expect(t.as(ben, "select * from public.card_price_cache")).rejects.toThrow();
  });
});
