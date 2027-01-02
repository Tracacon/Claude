import "server-only";
import { portalBookings, portalMode, type PortalOwner } from "./dealer-portal";
import { applyDasKDealerReplacements, approvedFloorBrands } from "./event-floor-dealers";
import { hasDasKHallPlan } from "./event-hall-plan";
import { fixBrand } from "@/lib/brand";
import {
  buildDealers,
  coverUrl,
  dealerBookings,
  dealerTables,
  EVENTS_WITHOUT_OWN_DETAILS_RULE,
  isTableBooking,
  DEALER_RELEASE_FIELD,
  isDealerReleased,
  TABLE_PRODUCT_ID,
  type DealerBooking,
  parseDescription,
  type EventDetails,
  type OdooAnswer,
  type OdooDealerProfile,
} from "@/lib/event-details";

/**
 * Liest Termine aus der Odoo-App „Veranstaltungen“ (Modell event.event).
 * Nur lesend. Der API-Schlüssel liegt ausschließlich auf dem Server (Cloudflare-Geheimnis ODOO_API_KEY).
 *
 * Bevorzugt die JSON-2-Schnittstelle (Odoo 19). Für ältere Versionen gibt es den klassischen Weg über
 * /jsonrpc, dafür braucht es zusätzlich ODOO_LOGIN (E-Mail des Odoo-Benutzers).
 */

const fixBrandOrNull = (v: string | null) => (v ? fixBrand(v) : v);

export type OdooEvent = {
  odoo_id: number;
  name: string;
  subtitle: string | null;
  starts_at: string;
  ends_at: string;
  timezone: string | null;
  venue: string | null;
  address: string | null;
  city: string | null;
  ticket_url: string | null;
  website_url: string | null;
  published: boolean;
  /** Nur bei kommenden Terminen; fehlt es, bleiben die gespeicherten Angaben erhalten. */
  details?: EventDetails;
};

export class OdooError extends Error {
  constructor(
    message: string,
    public readonly code: "not_configured" | "unauthorized" | "unreachable" | "bad_response",
  ) {
    super(message);
  }
}

export function odooConfig() {
  const url = (process.env.ODOO_URL ?? "").replace(/\/+$/, "");
  const key = process.env.ODOO_API_KEY ?? "";
  const publicUrl = (process.env.ODOO_PUBLIC_URL ?? url).replace(/\/+$/, "");
  const login = process.env.ODOO_LOGIN ?? "";
  let db = process.env.ODOO_DB ?? "";
  if (!db && url) {
    try {
      db = new URL(url).hostname.split(".")[0];
    } catch {
      db = "";
    }
  }
  return { url, key, publicUrl, login, db, configured: Boolean(url && key) };
}

const TIMEOUT_MS = 8000;
/**
 * Odoo speichert Titel und Beschreibung je Sprache. Ohne Angabe kommt die Sprache des API-Benutzers,
 * also womöglich eine alte Fassung. Die App zeigt dieselbe deutsche Fassung wie tracacon.de.
 */
const EVENT_LANG = "de_DE";

type Domain = (string | (string | number | boolean | number[])[])[];
type Caller = (model: string, method: string, kwargs: Record<string, unknown>, ids?: number[]) => Promise<unknown>;

async function post(url: string, body: unknown, headers: Record<string, string> = {}) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new OdooError(`Odoo nicht erreichbar: ${e instanceof Error ? e.message : String(e)}`, "unreachable");
  }
  return res;
}

function json2(cfg: ReturnType<typeof odooConfig>): Caller {
  return async (model, method, kwargs, ids) => {
    const headers: Record<string, string> = { Authorization: `bearer ${cfg.key}` };
    if (process.env.ODOO_DB) headers["X-Odoo-Database"] = process.env.ODOO_DB;
    const res = await post(`${cfg.url}/json/2/${model}/${method}`, ids ? { ids, ...kwargs } : kwargs, headers);
    if (res.status === 401 || res.status === 403) throw new OdooError("Odoo lehnt den API-Schlüssel ab", "unauthorized");
    if (res.status === 404) throw new OdooError("JSON-2-Schnittstelle nicht gefunden", "bad_response");
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new OdooError(`Odoo antwortet mit ${res.status}: ${text.slice(0, 200)}`, "bad_response");
    }
    return res.json();
  };
}

function classic(cfg: ReturnType<typeof odooConfig>): Caller {
  let uid: number | null = null;
  async function rpc(service: string, method: string, args: unknown[]) {
    const res = await post(`${cfg.url}/jsonrpc`, { jsonrpc: "2.0", method: "call", id: 1, params: { service, method, args } });
    const data = (await res.json().catch(() => null)) as { result?: unknown; error?: { message?: string; data?: { message?: string } } } | null;
    if (!data) throw new OdooError(`Odoo antwortet mit ${res.status}`, "bad_response");
    if (data.error) {
      const msg = data.error.data?.message ?? data.error.message ?? "Fehler";
      throw new OdooError(`Odoo: ${msg}`, /access|denied|auth/i.test(msg) ? "unauthorized" : "bad_response");
    }
    return data.result;
  }
  return async (model, method, kwargs, ids) => {
    if (uid === null) {
      const r = await rpc("common", "authenticate", [cfg.db, cfg.login, cfg.key, {}]);
      if (typeof r !== "number" || r <= 0) throw new OdooError("Odoo lehnt Anmeldung oder API-Schlüssel ab", "unauthorized");
      uid = r;
    }
    return rpc("object", "execute_kw", [cfg.db, uid, cfg.key, model, method, ids ? [ids] : [], kwargs]);
  };
}

type FieldInfo = { type: string; string?: string };
type Many2one = [number, string] | false;
type RawEvent = Record<string, unknown> & {
  id: number;
  name: string;
  date_begin: string;
  date_end: string;
  address_id?: Many2one;
};

/** "2027-01-03 09:00:00" (UTC in Odoo) → ISO-Zeitpunkt */
function utc(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  const d = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function httpsUrl(value: unknown) {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : null;
}

/** Erster EVENTIM-Link aus einem eigenen Feld oder aus der Beschreibung */
export function findTicketUrl(raw: Record<string, unknown>, ticketFields: string[]) {
  for (const f of ticketFields) {
    const u = httpsUrl(raw[f]);
    if (u) return u;
  }
  for (const value of Object.values(raw)) {
    if (typeof value !== "string" || !/eventim/i.test(value)) continue;
    const m = value.match(/https:\/\/[^\s"'<>]*eventim[^\s"'<>]*/i);
    if (m) return m[0].replace(/&amp;/g, "&").replace(/[),.;]+$/, "");
  }
  return null;
}

/** Tischbuchungen je Termin, für die Verknüpfung mit App-Konten (nicht öffentlich) */
export type OdooBookings = { odoo_id: number; bookings: DealerBooking[] }[];

/** Alle Termine, die ab "since" enden. Tischbuchungen kommender Termine gehen getrennt an onBookings. */
export async function fetchOdooEvents(since: Date, onBookings?: (b: OdooBookings) => void): Promise<OdooEvent[]> {
  const cfg = odooConfig();
  if (!cfg.configured) throw new OdooError("Odoo ist nicht eingerichtet (ODOO_URL, ODOO_API_KEY)", "not_configured");

  let call: Caller = json2(cfg);
  let fields: Record<string, FieldInfo>;
  try {
    fields = (await call("event.event", "fields_get", { attributes: ["type", "string"] })) as Record<string, FieldInfo>;
  } catch (e) {
    if (!(e instanceof OdooError) || e.code !== "bad_response" || !cfg.login) throw e;
    call = classic(cfg);
    fields = (await call("event.event", "fields_get", { attributes: ["type", "string"] })) as Record<string, FieldInfo>;
  }
  if (!fields || typeof fields !== "object" || !fields.date_begin) {
    throw new OdooError("Die Odoo-App „Veranstaltungen“ ist nicht verfügbar", "bad_response");
  }

  const ticketFields = Object.entries(fields)
    .filter(([name, f]) => name.startsWith("x_") && ["char", "text"].includes(f.type) && /eventim|ticket/i.test(`${name} ${f.string ?? ""}`))
    .map(([name]) => name);
  const wanted = ["name", "subtitle", "date_begin", "date_end", "date_tz", "address_id", "is_published", "website_url", "description", "note", "cover_properties"];
  const read = [...wanted.filter((f) => f in fields), ...ticketFields];

  const sinceStr = since.toISOString().slice(0, 19).replace("T", " ");
  const domain: Domain = [["date_end", ">=", sinceStr]];
  const raw = (await call("event.event", "search_read", {
    domain, fields: read, order: "date_begin asc", limit: 300, context: { lang: EVENT_LANG },
  })) as RawEvent[];
  if (!Array.isArray(raw)) throw new OdooError("Unerwartete Antwort von Odoo", "bad_response");

  // Veranstaltungsorte nachladen
  const partnerIds = [...new Set(raw.map((e) => (Array.isArray(e.address_id) ? e.address_id[0] : null)).filter((x): x is number => !!x))];
  const partners = new Map<number, { name: string | null; street: string | null; zip: string | null; city: string | null }>();
  if (partnerIds.length) {
    try {
      const rows = (await call("res.partner", "read", { fields: ["name", "street", "zip", "city"] }, partnerIds)) as Record<string, unknown>[];
      for (const p of rows ?? []) {
        partners.set(p.id as number, { name: text(p.name), street: text(p.street), zip: text(p.zip), city: text(p.city) });
      }
    } catch (e) {
      // Ohne Leserecht auf Kontakte nur den Namen aus dem Termin verwenden
      console.warn("Odoo-Orte", e instanceof Error ? e.message : e);
    }
  }

  const out: OdooEvent[] = [];
  for (const e of raw) {
    const starts = utc(e.date_begin);
    const ends = utc(e.date_end) ?? starts;
    const rawName = text(e.name);
    const name = rawName ? fixBrand(rawName) : rawName;
    if (!starts || !ends || !name) continue;
    const addrId = Array.isArray(e.address_id) ? e.address_id[0] : null;
    const p = addrId ? partners.get(addrId) : undefined;
    const website = typeof e.website_url === "string" && e.website_url.startsWith("/") ? `${cfg.publicUrl}${e.website_url}` : httpsUrl(e.website_url);
    out.push({
      odoo_id: e.id,
      name,
      subtitle: fixBrandOrNull(text(e.subtitle)),
      starts_at: starts,
      ends_at: ends,
      timezone: text(e.date_tz),
      venue: p?.name ?? (Array.isArray(e.address_id) ? text(e.address_id[1]) : null),
      address: p ? [p.street, [p.zip, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null : null,
      city: p?.city ?? null,
      ticket_url: findTicketUrl(e, ticketFields),
      website_url: httpsUrl(website),
      published: "is_published" in fields ? e.is_published === true : true,
    });
  }

  // Titelbild, Beschreibung, Händler und Händlertische für kommende Termine (wie auf tracacon.de)
  const upcoming = out.filter((e) => new Date(e.ends_at).getTime() >= Date.now() - 86400_000);
  if (upcoming.length) {
    const rawById = new Map(raw.map((e) => [e.id, e]));
    let extras: Map<number, Pick<EventDetails, "dealers" | "tables" | "floor_brands"> & { bookings: DealerBooking[] }> | null = null;
    try {
      extras = await fetchDealerExtras(call, upcoming.map((e) => e.odoo_id), cfg.publicUrl);
    } catch (e) {
      // Ohne Händler trotzdem weitermachen; die zuletzt gespeicherte Liste bleibt dann erhalten
      console.warn("Odoo-Händler", e instanceof Error ? e.message : e);
    }
    for (const e of upcoming) {
      const r = rawById.get(e.odoo_id);
      if (!r) continue;
      // Fehlende Felder sind keine Löschung. Beschreibungen und Titelbilder sind
      // unabhängig vom Händlerabgleich, die RPC übernimmt diese Teilangaben.
      const details: EventDetails = {};
      if ("cover_properties" in r) details.cover_url = coverUrl(r.cover_properties, cfg.publicUrl);
      if ("description" in r) details.description = parseDescription(r.description, cfg.publicUrl, e.name).map((b) => ({
        ...b,
        parts: b.parts.map((p) => ({ ...p, text: fixBrand(p.text) })),
      }));
      const x = extras?.get(e.odoo_id);
      if (extras) Object.assign(details, { dealers: x?.dealers ?? [], tables: x?.tables ?? null,
        ...(hasDasKHallPlan(e) ? {floor_brands: x?.floor_brands ?? {}} : {}) });
      if (Object.keys(details).length) e.details = extras && e.odoo_id === 9 && hasDasKHallPlan(e) ? applyDasKDealerReplacements(details) : details;
    }
    if (extras && onBookings) {
      onBookings(upcoming.map((e) => ({ odoo_id: e.odoo_id, bookings: extras.get(e.odoo_id)?.bookings ?? [] })));
    }
  }
  return out;
}

type Many2oneId = [number, string] | false | number;
const m2oId = (v: Many2oneId | undefined) => (Array.isArray(v) ? v[0] : typeof v === "number" ? v : null);

/** Händler (Tischbuchungen + Händlerprofile) und Händlertische für mehrere Termine auf einmal */
async function fetchDealerExtras(call: Caller, eventIds: number[], publicUrl: string) {
  // Regel: Als Händler eines Termins zählt nur, wer für genau diesen Termin einen Tisch gebucht hat
  // und vom Team freigegeben wurde.
  // Tisch = Ticket mit dem Odoo-Produkt „Ausstellertisch (Event)“, gebucht = bestätigter Verkaufsauftrag,
  // freigegeben = Haken „Händler freigegeben“ am Verkaufsauftrag (setzt das Team von Hand nach Zahlungseingang).
  const ticketsRaw = (await call("event.event.ticket", "search_read", {
    domain: [["event_id", "in", eventIds]],
    fields: ["event_id", "product_id", "seats_max", "seats_available", "sale_available", "is_sold_out"],
    limit: 1000,
  })) as { id: number; event_id: Many2oneId; product_id?: Many2oneId; seats_max?: unknown; seats_available?: unknown; sale_available?: unknown; is_sold_out?: unknown }[];
  const portal = portalMode() !== "off";
  if (portal && ticketsRaw.length >= 1000) throw new OdooError("Tischangaben unvollständig", "bad_response");
  const tickets = ticketsRaw.filter((t) => m2oId(t.product_id) === TABLE_PRODUCT_ID);
  const tableTicketIds = new Set(tickets.map((t) => t.id));

  type RegRaw = Record<string, unknown> & { id: number; event_id: Many2oneId; partner_id?: Many2oneId; event_ticket_id?: Many2oneId; sale_order_id?: Many2oneId };
  const rawRows = (await call("event.registration", "search_read", {
    domain: [["event_id", "in", eventIds], ["state", "in", ["open", "done"]], ["email", "!=", false]],
    fields: ["event_id", "email", "company_name", "partner_id", "event_ticket_id", "sale_status", "sale_order_id"],
    order: "id asc",
    limit: 5000,
  })) as RegRaw[];
  if (portal && rawRows.length >= 5000) throw new OdooError("Buchungsabgleich unvollständig", "bad_response");
  const bookedRaw = rawRows.filter((r) => isTableBooking(r, tableTicketIds));

  const orderIds = [...new Set(bookedRaw.map((r) => m2oId(r.sale_order_id)).filter((id): id is number => id !== null))];
  const orders = new Map<number, Record<string, unknown>>();
  if (orderIds.length) {
    const rows = (await call("sale.order", "search_read", {
      domain: [["id", "in", orderIds]],
      fields: portal ? [DEALER_RELEASE_FIELD, "partner_id", "state"] : [DEALER_RELEASE_FIELD],
      limit: 5000,
    })) as (Record<string, unknown> & { id: number })[];
    for (const o of rows) orders.set(o.id, o);
  }
  const regsRaw = bookedRaw.filter((r) => isDealerReleased(orders.get(m2oId(r.sale_order_id) ?? -1)));
  const regs = regsRaw.map((r) => ({
    orderPartner: (() => {
      const o = orders.get(m2oId(r.sale_order_id) ?? -1);
      return o?.state === "sale" ? m2oId(o.partner_id as Many2oneId) : null;
    })(),
    id: r.id,
    event_id: m2oId(r.event_id) ?? 0,
    email: typeof r.email === "string" ? r.email : null,
    company_name: typeof r.company_name === "string" ? r.company_name : null,
    partner_id: m2oId(r.partner_id),
  }));

  let owners: PortalOwner[] | null = null;
  if (portal && regs.length > 0) {
    // Die Konten müssen zu den freigegebenen Auftragskontakten gehören. Nie Passwörter lesen.
    const partners = [...new Set(regs.map(r => r.partner_id).filter((id): id is number => !!id))];
    if (partners.length) {
      try {
        const users = await call("res.users", "search_read", {
          domain: [["partner_id", "in", partners], ["active", "=", true]],
          fields: ["partner_id", "login", "email", "active", "share"], limit: 5001,
        }) as (Record<string, unknown> & { id: number })[];
        if (users.length <= 5000) owners = users.map(u => ({
          id: u.id, partner: m2oId(u.partner_id as Many2oneId), email: u.email,
          login: u.login, active: u.active, share: u.share,
        }));
      } catch {
        console.warn("Odoo-Portal kann nicht geprüft werden. Keine automatische Freigabe.");
      }
    }
  }

  let answers: OdooAnswer[] = [];
  if (regs.length) {
    const rows = (await call("event.registration.answer", "search_read", {
      domain: [["registration_id", "in", regs.map((r) => r.id)]],
      fields: ["registration_id", "question_id", "value_answer_id", "value_text_box"],
      limit: 50000,
    })) as Record<string, unknown>[];
    if (portal && rows.length >= 50000) throw new OdooError("Antworten unvollständig", "bad_response");
    answers = rows.map((a) => ({
      registration_id: m2oId(a.registration_id as Many2oneId) ?? 0,
      question_id: m2oId(a.question_id as Many2oneId),
      value_answer_id: m2oId(a.value_answer_id as Many2oneId),
      value_text_box: typeof a.value_text_box === "string" ? a.value_text_box : null,
    }));
  }

  const profileFields = [
    "x_name", "x_email", "x_link", "x_zustimmung", "x_ausgeblendet", "x_weitere_tcgs",
    "x_pokemon", "x_onepiece", "x_lorcana", "x_magic", "x_yugioh", "x_dragonball", "x_digimon", "x_riftbound", "x_cyberpunk",
    "x_einzelkarten", "x_sealed", "x_graded",
  ];
  const profiles = (await call("x_haendlerprofil", "search_read", {
    domain: [["x_ausgeblendet", "=", false], ["x_email", "!=", false]],
    fields: profileFields,
    order: "id asc",
    limit: 2000,
  })) as OdooDealerProfile[];

  if (portal && profiles.length >= 2000) throw new OdooError("Profile unvollständig", "bad_response");
  const logoIds = new Map<number, number>();
  if (profiles.length) {
    const atts = (await call("ir.attachment", "search_read", {
      domain: [["res_model", "=", "x_haendlerprofil"], ["res_field", "=", "x_logo"], ["res_id", "in", profiles.map((p) => p.id)], ["public", "=", true]],
      fields: ["res_id"],
      limit: 2000,
    })) as { id: number; res_id: number }[];
    for (const a of atts) logoIds.set(a.res_id, a.id);
  }

  const result = new Map<number, Pick<EventDetails, "dealers" | "tables" | "floor_brands"> & { bookings: DealerBooking[] }>();
  for (const id of eventIds) {
    const forEvent = regs.filter(r => r.event_id === id);
    const requireDetails = !EVENTS_WITHOUT_OWN_DETAILS_RULE.includes(id);
    result.set(id, {
      bookings: portal
        ? portalBookings(forEvent, owners, profiles, answers, logoIds, publicUrl, !EVENTS_WITHOUT_OWN_DETAILS_RULE.includes(id))
        : dealerBookings(forEvent, profiles),
      dealers: buildDealers(forEvent, answers, profiles, logoIds, publicUrl, requireDetails),
      ...(id === 9 ? {floor_brands: approvedFloorBrands(forEvent, rows =>
        buildDealers(rows, answers, profiles, logoIds, publicUrl, requireDetails))} : {}),
      tables: dealerTables(tickets.filter((t) => m2oId(t.event_id) === id)),
    });
  }
  return result;
}
