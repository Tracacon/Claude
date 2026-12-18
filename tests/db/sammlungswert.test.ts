// Sammlungswert-Sicherheit & Logik (20261221090000 + 20261221100000 + 20261221110000 + 20261221120000):
// Rollen: anon, fremd angemeldet (ben), fremdes Teamkonto (tara), Follower (finn), Eigentümer (ana), privates Profil (cem).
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
const ben = uid(232); // fremd angemeldet (kein Follower)
const finn = uid(234); // Follower von Ana und Cem
const tara = uid(235); // fremdes Teamkonto (kein Follower)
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
  await t.member(finn, "FinnWert");
  await t.member(tara, "TaraTeam");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tara]);
  await t.member(cem, "CemWert");
  await t.as(cem, "select public.update_privacy('followers', false)");
  await t.as(finn, "select public.follow_user($1)", [ana]);
  await t.as(finn, "select public.follow_user($1)", [cem]);
});

describe("Sammlungswert in der Datenbank (Paket B + Sicherheitsreparatur)", () => {
  let publicBinderId: string;
  let followersBinderId: string;
  let privateBinderId: string;
  let publicCardId: string;
  let followersCardId: string;
  let privateCardId: string;
  let looseCardId: string;

  it("hält private Schätzwerte strikt getrennt von listings und blockiert direkten Tabellenzugriff für alle Rollen", async () => {
    publicBinderId = await createBinder(ana, "Öffentlich", "public");
    followersBinderId = await createBinder(ana, "Follower-Ordner", "followers");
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

    followersCardId = await createListing(ana, {
      title: "Pikachu Promo",
      tcg: "pokemon",
      kind: "single",
      offer: "trade",
      handover_event: true,
      status: "collection",
      quantity: 1,
      photos: [],
    });
    await t.as(ana, "select public.set_listing_binder($1, $2, null)", [followersCardId, followersBinderId]);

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

    looseCardId = await createListing(ana, {
      title: "Lose Karte ohne Binder",
      tcg: "pokemon",
      kind: "single",
      offer: "trade",
      handover_event: true,
      status: "collection",
      quantity: 1,
      photos: [],
    });

    // Spalte estimated_value_cents existiert nicht mehr auf der lesbaren Tabelle listings
    const colCheck = await t.db.query(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'listings' and column_name = 'estimated_value_cents'`,
    );
    expect(colCheck.rows).toEqual([]);

    // Schätzwerte setzen: nur Eigentümer darf schreiben
    await t.as(ana, "select public.set_listing_estimated_value($1, $2)", [followersCardId, 2500]);
    await t.as(ana, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 45000]);
    await t.as(ana, "select public.set_listing_estimated_value($1, $2)", [looseCardId, 1700]);
    await expect(t.as(ben, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 100])).rejects.toThrow();
    await expect(t.as(finn, "select public.set_listing_estimated_value($1, $2)", [followersCardId, 100])).rejects.toThrow();
    await expect(t.as(ana, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 0])).rejects.toThrow();

    // Direkter Tabellenzugriff auf listing_estimated_values ist für ALLE äußeren Rollen gesperrt
    for (const actor of [null, ben, finn, ana]) {
      await expect(t.as(actor, "select * from public.listing_estimated_values")).rejects.toThrow();
    }

    // Auch andere API-Wege (get_listing, profile_collection, listings) enthalten keinen Schätzwert
    const detail = await t.as<{ get_listing: Record<string, unknown> }>(ben, "select public.get_listing($1)", [publicCardId]);
    expect(JSON.stringify(detail.rows[0].get_listing)).not.toContain("estimated_value");

    // Standardmäßig (show_collection_value = false): nur Eigentümer sieht Daten
    const ownerView = await getValuation(ana, "AnaWert");
    expect(ownerView.allowed).toBe(true);
    expect(ownerView.is_owner).toBe(true);
    expect(ownerView.public_enabled).toBe(false);
    expect(ownerView.items.find((x) => x.id === privateCardId)?.estimated_value_cents).toBe(45000);
    expect(ownerView.items.find((x) => x.id === looseCardId)?.estimated_value_cents).toBe(1700);

    for (const viewer of [null, ben, finn, tara]) {
      expect(await getValuation(viewer, "AnaWert")).toEqual({
        allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null,
      });
    }
  });

  it("beschränkt das Beschreiben des Preis-Caches strikt auf den vertrauenswürdigen Server", async () => {
    // Negativtest: weder Gast noch angemeldetes Konto (auch nicht Eigentümer der Karte!) darf Cache beschreiben
    for (const actor of [null, ben, ana]) {
      await expect(
        t.as(
          actor,
          "select public.upsert_card_price_cache($1, $2, $3, $4, $5, $6, $7, null, null, null, null, null, now())",
          ["tcgdex:sv03.5-054", 733555, 1, 1, 1, 1, 1],
        ),
      ).rejects.toThrow();
    }

    // Positivtest über die produktive Dienstrolle service_role (nicht DB-Eigentümer!)
    await t.db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      await tx.query(
        "select public.upsert_card_price_cache($1, $2, $3, $4, $5, $6, $7, null, null, null, null, null, now())",
        ["tcgdex:sv03.5-054", 733555, 800, 820, 790, 750, 20],
      );
    });
    const ownerView = await getValuation(ana, "AnaWert");
    const enton = ownerView.items.find((x) => x.id === publicCardId);
    expect(enton?.cache?.normal_trend_cents).toBe(800);
    expect(enton?.cache?.normal_low_cents).toBe(20);
  });

  it("prüft alle Rollen (inkl. fremdes Teamkonto & lose Karten) bei Opt-in, Opt-out, Block, Binder-Wechsel und privatem Profil", async () => {
    await t.as(ana, "select public.set_collection_value_visibility(true)");

    // anon + fremd angemeldet + fremdes Teamkonto: sehen NUR öffentlichen Binder (Enton 800 Cent),
    // KEINE losen Karten (1700 Cent), KEINE Einzelkarten, KEINEN Follower-/Privat-Binder (auch kein is_team()-Bypass!)
    for (const viewer of [null, ben, tara]) {
      const view = await getValuation(viewer, "AnaWert");
      expect(view.allowed).toBe(true);
      expect(view.is_owner).toBe(false);
      expect(view.items).toEqual([]);
      expect(view.public_summary?.total_cents).toBe(800);
      expect(view.public_summary?.total_cards).toBe(1);
      expect(view.public_summary?.by_binder.map((b) => b.binder_id)).toEqual([publicBinderId]);
    }

    // Follower (Finn): sieht öffentlichen + Follower-Binder (800 + 2500 = 3300 Cent),
    // aber WEDER privaten Binder (45000 Cent) NOCH lose Karte ohne Binder (1700 Cent) und KEINE Einzelkarten
    const followerView = await getValuation(finn, "AnaWert");
    expect(followerView.items).toEqual([]);
    expect(followerView.public_summary?.total_cents).toBe(3300);
    expect(followerView.public_summary?.total_cards).toBe(2);
    expect(followerView.public_summary?.by_binder.map((b) => b.binder_id)).not.toContain(privateBinderId);
    expect(followerView.public_summary?.by_binder.map((b) => b.binder_id)).not.toContain(null);

    // Blockierter Nutzer darf auch bei Opt-in nichts sehen
    await t.as(ana, "select public.block_user($1)", [ben]);
    expect(await getValuation(ben, "AnaWert")).toEqual({
      allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null,
    });
    await t.as(ana, "select public.unblock_user($1)", [ben]);

    // Wechsel des öffentlichen Binders auf privat → sofort aus allen Nicht-Eigentümer-Aggregaten (auch Team!) verschwunden
    await t.as(ana, "select public.save_binder($1, 'Öffentlich', 'blue', 'private', 'none')", [publicBinderId]);
    expect((await getValuation(null, "AnaWert")).public_summary?.total_cents).toBe(0);
    expect((await getValuation(ben, "AnaWert")).public_summary?.total_cents).toBe(0);
    expect((await getValuation(tara, "AnaWert")).public_summary?.total_cents).toBe(0);
    expect((await getValuation(finn, "AnaWert")).public_summary?.total_cents).toBe(2500);

    // Zurück auf public, dann Opt-out → sofort wieder gesperrt (auch für fremdes Teamkonto)
    await t.as(ana, "select public.save_binder($1, 'Öffentlich', 'blue', 'public', 'none')", [publicBinderId]);
    await t.as(ana, "select public.set_collection_value_visibility(false)");
    for (const viewer of [null, ben, finn, tara]) {
      expect(await getValuation(viewer, "AnaWert")).toEqual({
        allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null,
      });
    }

    // Privates Profil (Cem): Nicht-Follower (inkl. fremdes Teamkonto!) sehen nichts;
    // Follower sieht nach Opt-in NUR sichtbare Binder, NICHT lose Karten ohne Binder
    const cemLooseCard = await createListing(cem, {
      title: "Cems lose Karte",
      tcg: "pokemon",
      kind: "single",
      offer: "trade",
      handover_event: true,
      status: "collection",
      quantity: 1,
      photos: [],
    });
    await t.as(cem, "select public.set_listing_estimated_value($1, $2)", [cemLooseCard, 900]);
    const cemBinder = await createBinder(cem, "Cems Follower-Binder", "followers");
    const cemBinderCard = await createListing(cem, {
      title: "Cems Binder-Karte",
      tcg: "pokemon",
      kind: "single",
      offer: "trade",
      handover_event: true,
      status: "collection",
      quantity: 1,
      photos: [],
    });
    await t.as(cem, "select public.set_listing_binder($1, $2, null)", [cemBinderCard, cemBinder]);
    await t.as(cem, "select public.set_listing_estimated_value($1, $2)", [cemBinderCard, 1200]);
    await t.as(cem, "select public.set_collection_value_visibility(true)");
    for (const denied of [null, ben, tara]) {
      expect(await getValuation(denied, "CemWert")).toEqual({
        allowed: false, is_owner: false, public_enabled: null, items: [], public_summary: null,
      });
    }
    const finnOnCem = await getValuation(finn, "CemWert");
    expect(finnOnCem.allowed).toBe(true);
    expect(finnOnCem.items).toEqual([]);
    expect(finnOnCem.public_summary?.total_cents).toBe(1200);
    expect(finnOnCem.public_summary?.total_cards).toBe(1);
    expect(finnOnCem.public_summary?.by_binder.map((b) => b.binder_id)).toEqual([cemBinder]);
  });

  it("berechnet Tages-Snapshots serverseitig inkl. basis_hash, schreibt keinen 0-€-Punkt bei 0 Abdeckung und bleibt privat", async () => {
    // Alte frei parametrisierbare Snapshot-RPC existiert nicht mehr
    await expect(t.as(ana, "select public.record_collection_value_snapshot(999999, 1, 1)")).rejects.toThrow();

    // Nutzer Ben hat 1 unbewertete Karte → capture gibt false zurück und schreibt KEINEN 0-€-Punkt
    await createListing(ben, {
      title: "Unbewertete Karte",
      tcg: "one_piece",
      kind: "single",
      offer: "trade",
      handover_event: true,
      status: "collection",
      quantity: 1,
      photos: [],
    });
    const skipped = await t.as<{ capture_my_collection_value_snapshot: boolean }>(
      ben,
      "select public.capture_my_collection_value_snapshot()",
    );
    expect(skipped.rows[0].capture_my_collection_value_snapshot).toBe(false);
    expect((await t.as(ben, "select * from public.my_collection_value_history(365)")).rows).toEqual([]);

    // Fehlende oder veraltete Cache-Zeile (> 24h) für eine Karte ohne eigenen Schätzwert/Verkaufspreis blockiert Snapshot in SQL
    await t.db.query(
      "update public.card_price_cache set fetched_at = now() - interval '25 hours' where card_ref = $1",
      ["tcgdex:sv03.5-054"],
    );
    const staleBlocked = await t.as<{ capture_my_collection_value_snapshot: boolean }>(
      ana,
      "select public.capture_my_collection_value_snapshot()",
    );
    expect(staleBlocked.rows[0].capture_my_collection_value_snapshot).toBe(false);
    expect((await t.as(ana, "select * from public.my_collection_value_history(365)")).rows).toEqual([]);

    // Mit eigenem Schätzwert auf genau dieser Karte ist kein Markt-Refresh mehr nötig → Snapshot gelingt!
    await t.as(ana, "select public.set_listing_estimated_value($1, $2)", [publicCardId, 900]);
    const okWithOverride = await t.as<{ capture_my_collection_value_snapshot: boolean }>(
      ana,
      "select public.capture_my_collection_value_snapshot()",
    );
    expect(okWithOverride.rows[0].capture_my_collection_value_snapshot).toBe(true);
    // Override wieder entfernen und Cache als frisch markieren für die nächsten Prüfungen
    await t.as(ana, "select public.set_listing_estimated_value($1, null)", [publicCardId]);
    await t.db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      await tx.query(
        "select public.upsert_card_price_cache($1, $2, $3, $4, $5, $6, $7, null, null, null, null, null, now())",
        ["tcgdex:sv03.5-054", 733555, 800, 820, 790, 750, 20],
      );
    });

    // Ana: 800 (Enton) + 2500 (Pikachu) + 45000 (Glurak PSA 10) + 1700 (lose Karte) = 50000 Cent, 4 Karten
    const ok1 = await t.as<{ capture_my_collection_value_snapshot: boolean }>(
      ana,
      "select public.capture_my_collection_value_snapshot()",
    );
    expect(ok1.rows[0].capture_my_collection_value_snapshot).toBe(true);
    const h1 = await t.as<{ total_cents: string; valued_count: number; card_count: number; basis_hash: string }>(
      ana,
      "select total_cents, valued_count, card_count, basis_hash from public.my_collection_value_history(365)",
    );
    expect(h1.rows).toHaveLength(1);
    expect(Number(h1.rows[0].total_cents)).toBe(50000);
    expect(h1.rows[0].card_count).toBe(4);
    const firstHash = h1.rows[0].basis_hash;
    expect(firstHash).toMatch(/^[0-9a-f]{32}$/);

    // Manuelle Wertkorrektur bei GLEICHER Kartenanzahl (4) ändert basis_hash erkennbar
    await t.as(ana, "select public.set_listing_estimated_value($1, $2)", [privateCardId, 50000]);
    await t.as(ana, "select public.capture_my_collection_value_snapshot()");
    const h2 = await t.as<{ total_cents: string; card_count: number; basis_hash: string }>(
      ana,
      "select total_cents, card_count, basis_hash from public.my_collection_value_history(365)",
    );
    expect(h2.rows).toHaveLength(1);
    expect(Number(h2.rows[0].total_cents)).toBe(55000);
    expect(h2.rows[0].card_count).toBe(4);
    expect(h2.rows[0].basis_hash).not.toBe(firstHash);

    // Stichtag Preis-pro-Stück: Ein alter Tageswert (alte Methode, gleicher Bestand) bleibt erhalten,
    // hat aber eine andere Vergleichsbasis als der neue Tageswert -> kein Trend über die Grenze.
    const def = await t.db.query<{ d: string }>(
      "select pg_get_functiondef('public.capture_my_collection_value_snapshot()'::regprocedure) as d",
    );
    expect(def.rows[0].d).toContain("preis-pro-stueck-v1");
    await t.db.query(
      `insert into public.collection_value_history (user_id, day, total_cents, valued_count, card_count, basis_hash)
       select user_id, day - 1, total_cents - 3000, valued_count, card_count, md5('alte-methode')
         from public.collection_value_history where user_id = $1 order by day desc limit 1`,
      [ana],
    );
    const two = await t.as<{ day: string; card_count: number; basis_hash: string }>(
      ana,
      "select day, card_count, basis_hash from public.my_collection_value_history(365) order by day",
    );
    expect(two.rows).toHaveLength(2);
    expect(two.rows[0].card_count).toBe(two.rows[1].card_count);
    expect(two.rows[0].basis_hash).not.toBe(two.rows[1].basis_hash);

    // Verlauf bleibt strikt privat – weder Follower noch andere Nutzer noch Gäste können ihn lesen
    expect((await t.as(finn, "select * from public.my_collection_value_history(365)")).rows).toEqual([]);
    await expect(t.as(null, "select * from public.my_collection_value_history(365)")).rejects.toThrow();
    await expect(t.as(finn, "select * from public.collection_value_history")).rejects.toThrow();
    await expect(t.as(finn, "select * from public.card_price_cache")).rejects.toThrow();
  });

  it("bestätigt die Rollout-Nachprüfung aus docs/SAMMLUNGSWERT.md (Spalte, Alt-RPC, Rollen, enges Aggregat)", async () => {
    const check = await t.db.query<{
      alte_spalte_entfernt: boolean;
      alte_rpc_entfernt: boolean;
      cache_nur_service_role: boolean;
      enges_oeffentliches_aggregat: boolean;
    }>(`
      select
        not exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'listings' and column_name = 'estimated_value_cents'
        ) as alte_spalte_entfernt,
        not exists (
          select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'record_collection_value_snapshot'
        ) as alte_rpc_entfernt,
        exists (
          select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'upsert_card_price_cache'
            and not has_function_privilege('public', p.oid, 'EXECUTE')
            and not has_function_privilege('anon', p.oid, 'EXECUTE')
            and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
            and has_function_privilege('service_role', p.oid, 'EXECUTE')
        ) as cache_nur_service_role,
        exists (
          select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'get_collection_valuation_data'
            and pg_get_functiondef(p.oid) not like '%binder_visible%'
        ) as enges_oeffentliches_aggregat
    `);
    expect(check.rows[0]).toEqual({
      alte_spalte_entfernt: true,
      alte_rpc_entfernt: true,
      cache_nur_service_role: true,
      enges_oeffentliches_aggregat: true,
    });
  });
});
