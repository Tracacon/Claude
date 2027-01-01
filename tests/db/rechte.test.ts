// Prüft die Rechte so, wie sie in echtem Supabase gelten (die Testdatenbank vergibt wie Supabase
// automatisch Rechte an alles Neue, siehe supabase-stub.sql). Schlägt ein Test hier fehl, hat eine
// Migration vergessen, Rechte wegzunehmen – oder eine neue Funktion soll wirklich öffentlich sein,
// dann gehört sie bewusst in die Liste unten.
import { beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./helpers";

type Db = Awaited<ReturnType<typeof createDb>>;

/** Funktionen mit vollen Rechten (security definer), die auch Besucher ohne Anmeldung aufrufen dürfen */
const PUBLIC_DEFINER_FUNCTIONS = [
  "binder_like_state",
  "binder_visible",
  "can_view_post",
  "can_view_profile",
  "dealer_challenge_board", "desk_wait_enabled", "desk_wait_entry_status", "desk_wait_status", "desk_wait_redeem", "desk_wait_estimate_get", "entry_wait_enabled", "entry_wait_redeem", "entry_wait_status", // Händler-Challenge: freigegebene Händler im Hallenplan (öffentlich)
  "entry_status", // Öffentliche Einlassanzeige; nur Gäste-Status ohne individuelle Daten
  "entry_status_v3", // Tageskasse und Einlass; private Zähler nur nach Teamprüfung
  "entry_status_v4", // wie v3, dazu der Grund der Einlasspause
  "entry_ticket_ready", // Boolesche Gültigkeit einer Gastnummer, ohne Kennungen oder Einlassdaten
  "entry_times_get", // Einlasszeiten eines veröffentlichten Events (nur Uhrzeiten)
  "event_listings",
  "event_stand_infos", // Händlerleiste unter dem Hallenplan: eigene Angaben freigegebener Händler (öffentlich)
  "event_stand_shops",
  "event_sync_state",
  "event_wifi_read", // Nur ausdrücklich freigegebenes Gast-WLAN; Händler/Team rollen- und eventgeprüft.
  "explore_posts",
  "feed",
  "get_collection_valuation_data", // Sammlungswert: nur mit Freigabe und nur für sichtbare Profile/Binder; sonst leer
  "get_event",
  "get_listing",
  "get_post",
  "get_profile",
  "is_blocked_between",
  "is_team",
  "label_lookup",
  "list_events",
  "list_follows",
  "listing_interest_state",
  "listing_like_state",
  "new_members",
  "post_binder_previews", // Nur bereits sichtbare Binder-Beiträge, nach Post-ID begrenzt
  "post_comments",
  "profile_badges",
  "profile_binders",
  "profile_collection",
  "profile_dealer_events", // Händlerprofil: Messen, auf denen jemand ausstellt (öffentlich wie das Profil)
  "profile_dealer_overview", // Reiter „Händler“: Messen, Stand, freigegebener Charakter (Status und Zahlen nur für den Händler selbst)
  "profile_dealer_shop", // Händlerprofil: selbst gepflegte Shop-Angaben (Logo, Name, Sortiment), öffentlich wie das Profil
  "profile_events",
  "profile_highlights",
  "profile_highlights_v2",
  "profile_listings",
  "profile_posts",
  "search_listings",
  "search_profiles",
  "website_new_members", // Website: ausschließlich freigegebene Nicknames
];

/** Nur für den Server mit geheimem Schlüssel – nie für Besucher oder Mitglieder */
const SERVER_ONLY_FUNCTIONS = [
  "claim_push",
  "entry_hall_guest_redeem",
  "entry_hall_guest_step",
  "entry_hall_guest_tick_many",
  "drop_push_subscription",
  "import_instagram_post",
  "instagram_state",
  "instagram_sync_done",
  "push_targets",
  "sync_dealer_bookings",
  "sync_dealer_portal",
  "_bind_dealer_portal",
  "dealer_portal_code_allowed",
  "search_match_recipients",
  "sync_events",
  "sync_events_failed",
  "upsert_card_price_cache",
];

describe("Rechte wie in echtem Supabase", () => {
  let t: Db;
  beforeAll(async () => {
    t = await createDb();
  });

  it("Besucher erreichen nur freigegebene Funktionen mit vollen Rechten", async () => {
    const { rows } = await t.db.query<{ proname: string }>(`
      select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
      order by 1`);
    expect(rows.map((r) => r.proname)).toEqual([...PUBLIC_DEFINER_FUNCTIONS].sort());
  });

  it("Server-Funktionen sind für Besucher und Mitglieder gesperrt", async () => {
    const { rows } = await t.db.query<{ proname: string; anon: boolean; authd: boolean }>(
      `select p.proname, has_function_privilege('anon', p.oid, 'execute') anon,
              has_function_privilege('authenticated', p.oid, 'execute') authd
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = any($1)`,
      [SERVER_ONLY_FUNCTIONS],
    );
    expect(new Set(rows.map((r) => r.proname))).toEqual(new Set(SERVER_ONLY_FUNCTIONS));
    expect(rows.filter((r) => r.anon || r.authd).map((r) => r.proname)).toEqual([]);
  });

  it("jedes Tabellenrecht hat eine passende Regel", async () => {
    const { rows } = await t.db.query<{ issue: string }>(`
      select c.relname || ': ' || r.role || ' ' || lower(k.cmd) as issue
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('anon'), ('authenticated')) r(role)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) k(cmd)
      where n.nspname = 'public' and c.relkind = 'r'
        and has_table_privilege(r.role, c.oid, k.cmd)
        and not exists (
          select 1 from pg_policies p
          where p.schemaname = 'public' and p.tablename = c.relname
            and (p.cmd = k.cmd or p.cmd = 'ALL')
            and (r.role = any(p.roles) or 'public' = any(p.roles))
        )
      order by 1`);
    expect(rows.map((r) => r.issue)).toEqual([]);
  });

  it("niemand von außen darf Tabellen leeren oder Auslöser anlegen", async () => {
    const { rows } = await t.db.query<{ issue: string }>(`
      select c.relname || ': ' || r.role || ' ' || lower(k.p) as issue
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('anon'), ('authenticated')) r(role)
      cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) k(p)
      where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege(r.role, c.oid, k.p)
      order by 1`);
    expect(rows.map((r) => r.issue)).toEqual([]);
  });
});
