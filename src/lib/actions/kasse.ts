"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import type { KasseBlocks, KasseHall, KasseReport, KasseState, KasseTicket, KasseTicketCheck, KasseTier } from "@/lib/kasse";
import { confirmedHallScan } from "@/lib/hall";
import type { StaffLog } from "@/lib/staff-log";
import { createClient } from "@/lib/supabase/server";
import { pushDeskWait } from "@/lib/push";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional();
const base = { event: z.uuid(), rehearsal: z.boolean() };
type Fail = { error: string };

async function role() {
  const profile = await getMyProfile();
  return profile?.role === "admin" ? "admin" : profile?.role === "team" ? "team" : null;
}

export async function kasseState(input: { event: string; rehearsal: boolean; at?: string | null }): Promise<KasseState | Fail> {
  const p = z.object({ ...base, at: time }).safeParse(input);
  if (!p.success || !(await role())) return { error: "forbidden" };
  const db = await createClient();
  const { event, rehearsal } = p.data;
  const [{ data, error }, entry, admitted] = await Promise.all([
    db.rpc("pos_state", { p_event: event, p_rehearsal: rehearsal, p_at: p.data.at ?? null }),
    db.rpc("entry_status_v3", { p_event: event, p_rehearsal: rehearsal, p_team: true, p_desk: false }),
    ticketsAdmitted(event, rehearsal),
  ]);
  if (error || !data) return { error: "unavailable" };
  const state = data as KasseState;
  state.admittedPersons += admitted;
  // Einlasspause: Die Kasse sagt Käufern vorher, dass sie warten müssen.
  const e = entry.data as { stopUntil: string | null; capacityHold?: boolean; closed?: boolean; serverNow: string } | null;
  const hold = e?.capacityHold === true || e?.stopUntil === "infinity";
  const until = !hold && e?.stopUntil && Date.parse(e.stopUntil) > Date.parse(e.serverNow) ? e.stopUntil : null;
  state.entryPause = !e || e.closed ? null : hold ? { until: null } : until ? { until } : null;
  state.entryClosed = e?.closed === true;
  state.tickets = await saleTickets(event, rehearsal, state.recent.map((s) => s.number));
  return state;
}

/** Einzeln eingelassene Tickets der Tageskasse; 0, solange 20261225220000_einlass_ordnen.sql fehlt */
async function ticketsAdmitted(event: string, rehearsal: boolean): Promise<number> {
  const { data, error } = await (await createClient()).rpc("pos_tickets_admitted", { p_event: event, p_rehearsal: rehearsal });
  return error || typeof data !== "number" ? 0 : data;
}

/** Ticketnummern je Verkauf; leer, solange 20261225220000_einlass_ordnen.sql fehlt */
async function saleTickets(event: string, rehearsal: boolean, numbers: number[]): Promise<Record<string, KasseTicket[]>> {
  if (!numbers.length) return {};
  const { data, error } = await (await createClient()).rpc("pos_sale_tickets", { p_event: event, p_rehearsal: rehearsal, p_numbers: numbers });
  return error || !data ? {} : data as Record<string, KasseTicket[]>;
}

const sellSchema = z.object({
  ...base, request: z.uuid(), number: z.number().int().min(0).max(2147483647), method: z.enum(["bar", "karte"]), at: time, tier: z.string().max(20),
  lines: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,20}$/), qty: z.number().int().min(1).max(50), cents: z.number().int().min(0).max(100000) })).min(1).max(10),
});

export type KasseSold = {
  number: number; receipt?: number; totalCents: number; persons: number; ticketCode?: string | null;
  /** Eine Ticketnummer pro Person */
  tickets?: KasseTicket[];
  /** Einlass-Nummern, wenn der Einlass gerade pausiert */
  entryNumbers?: { from: number; to: number } | null;
};

export async function kasseSell(input: z.input<typeof sellSchema>): Promise<{ sale: KasseSold; next: number | null; replay?: boolean } | (Fail & { next?: number | null })> {
  const p = sellSchema.safeParse(input);
  if (!p.success || !(await role())) return { error: "invalid" };
  const db = await createClient();
  const { event, rehearsal, request } = p.data;
  const { data, error } = await db.rpc("pos_sell", {
    p_event: event, p_rehearsal: rehearsal, p_request: request, p_number: p.data.number,
    p_lines: p.data.lines, p_method: p.data.method, p_at: p.data.at ?? null, p_tier: p.data.tier,
  });
  if (error || !data) return { error: error?.message?.includes("cash_off") ? "cash_off" : error?.message?.includes("kasse_locked") ? "kasse_locked" : "unavailable" };
  if ("error" in data || !data.sale?.receipt) return data;
  const sale = data.sale as KasseSold;
  sale.tickets = (await saleTickets(event, rehearsal, [sale.receipt!]))[String(sale.receipt)] ?? [];
  // Pausiert der Einlass, stellen sich Käufer mit Einlass-Nummern hinten an. Gleiche Anfrage, gleiche Nummern.
  const numbers = await db.rpc("entry_issue_many", { p_event: event, p_rehearsal: rehearsal, p_count: Math.min(50, sale.persons), p_request: request });
  sale.entryNumbers = !numbers.error && numbers.data && "from" in numbers.data ? numbers.data as { from: number; to: number } : null;
  try{if((await db.rpc("entry_wait_enabled",{p_event:event,p_rehearsal:rehearsal})).data===true){const linked=await db.rpc("entry_wait_sale_link",{p_event:event,p_rehearsal:rehearsal,p_sale:sale.receipt});if(linked.data?.ok&&linked.data.entryFrom!=null)sale.entryNumbers={from:Number(linked.data.entryFrom),to:Number(linked.data.entryTo)};}}catch{/* Ein bestätigter Verkauf darf nicht als fehlgeschlagen erscheinen. */}
  if (!rehearsal) pushDeskWait(event);
  return { ...data, sale };
}

const ticketSchema = z.object({ ...base, code: z.string().trim().min(4).max(40), admit: z.enum(["one", "all"]).nullable() });

/** Ticket der Tageskasse am Einlass prüfen und einlassen (nur Admins, wie die ganze Einlasssteuerung) */
export async function kasseTicketCheck(input: z.input<typeof ticketSchema>): Promise<KasseTicketCheck | Fail> {
  const x = ticketSchema.safeParse(input);
  if (!x.success) return { error: "ticket_invalid" };
  if ((await role()) !== "admin") return { error: "forbidden" };
  const { event, rehearsal, code, admit } = x.data;
  const { data, error } = await (await createClient()).rpc("pos_ticket_check", { p_event: event, p_rehearsal: rehearsal, p_code: code, p_admit: admit });
  return error || !data ? { error: error?.code === "PGRST202" ? "missing" : "unavailable" } : data;
}

const station = z.enum(["band", "out"]);
const hallJoinSchema = z.object({ ...base, station: station.nullable() });
const hallTickSchema = z.object({ ...base, station, delta: z.number().int().min(-10).max(10).refine((n) => n !== 0) });
const hallScanSchema = z.object({ ...base, scanned: z.number().int().min(0).max(100000) });
const hallSetSchema = z.object({ ...base, inside: z.number().int().min(0).max(100000).nullable(), capacity: z.number().int().min(1).max(100000).nullable() });
const hallResult = (data: unknown, error: { code?: string } | null): KasseHall | Fail =>
  error || !data ? { error: error?.code === "PGRST202" ? "missing" : error?.code === "42501" ? "forbidden" : "unavailable" }
    : typeof (data as Fail).error === "string" ? { error: (data as Fail).error } : data as KasseHall;

/** Hallenzähler lesen: Belegung, Zählstellen, Scannerstand. Team und Admins. */
export async function hallState(input: { event: string; rehearsal: boolean }): Promise<KasseHall | Fail> {
  const x = z.object(base).safeParse(input);
  if (!x.success || !(await role())) return { error: "forbidden" };
  const { data, error } = await (await createClient()).rpc("entry_hall_get", { p_event: x.data.event, p_rehearsal: x.data.rehearsal });
  return hallResult(data, error);
}
/** Zählstelle wählen oder verlassen (null). Das Gerät meldet sich damit auch regelmäßig als „zählt gerade“. */
export async function hallJoin(input: z.input<typeof hallJoinSchema>): Promise<KasseHall | Fail> {
  const x = hallJoinSchema.safeParse(input);
  if (!x.success || !(await role())) return { error: "forbidden" };
  const { data, error } = await (await createClient()).rpc("entry_hall_join", { p_event: x.data.event, p_rehearsal: x.data.rehearsal, p_station: x.data.station });
  return hallResult(data, error);
}
/** Ein Tipp an der eigenen Zählstelle */
export async function hallTick(input: z.input<typeof hallTickSchema>): Promise<KasseHall | Fail> {
  const x = hallTickSchema.safeParse(input);
  if (!x.success || !(await role())) return { error: "forbidden" };
  const { data, error } = await (await createClient()).rpc("entry_hall_tick", { p_event: x.data.event, p_rehearsal: x.data.rehearsal, p_station: x.data.station, p_delta: x.data.delta });
  return hallResult(data, error);
}
/** Idempotenter Zählstapel: genau dieselben Operations-IDs bei jeder Wiederholung. */
const hallBatchSchema = z.object({ ...base, actor:z.uuid(), station, ops: z.array(z.object({ op: z.uuid(), delta: z.union([z.literal(-1), z.literal(1), z.literal(5)]) })).min(1).max(100) });
export async function hallTickMany(input: z.input<typeof hallBatchSchema>): Promise<KasseHall | Fail> {
  const x = hallBatchSchema.safeParse(input);
  if (!x.success) return { error: "invalid" };
  const me=await getMyProfile();
  if(!me||me.id!==x.data.actor||(me.role!=="admin"&&me.role!=="team"))return {error:"forbidden"};
  const { event, rehearsal, station, ops } = x.data;
  const { data, error } = await (await createClient()).rpc("entry_hall_tick_many", { p_event: event, p_rehearsal: rehearsal, p_station: station, p_ops: ops });
  const result=hallResult(data,error);
  if("error" in result)return result.error==="missing"?{error:"batch_missing"}:result;
  return result.me===me.id&&result.mine===station&&Array.isArray(result.people)?result:{error:"unavailable"};
}
/** Neuer Gesamtstand der gescannten Tickets */
export async function hallScan(input: z.input<typeof hallScanSchema>): Promise<KasseHall | Fail> {
  const x = hallScanSchema.safeParse(input);
  if (!x.success || !(await role())) return { error: "forbidden" };
  const { data, error } = await (await createClient()).rpc("entry_hall_scan", { p_event: x.data.event, p_rehearsal: x.data.rehearsal, p_scanned: x.data.scanned });
  const result = hallResult(data, error);
  if ("error" in result) return result;
  return confirmedHallScan(result, x.data.scanned) ? result : { error: "scan_unconfirmed" };
}
/** Admins: Belegung korrigieren und Höchstzahl setzen */
export async function hallSet(input: z.input<typeof hallSetSchema>): Promise<KasseHall | Fail> {
  const x = hallSetSchema.safeParse(input);
  if (!x.success || (await role()) !== "admin") return { error: "forbidden" };
  const { data, error } = await (await createClient()).rpc("entry_hall_set", { p_event: x.data.event, p_rehearsal: x.data.rehearsal, p_inside: x.data.inside, p_capacity: x.data.capacity });
  return hallResult(data, error);
}

const voidSchema = z.object({ ...base, number: z.number().int().min(1), reason: z.string().trim().min(3).max(200) });

export async function kasseVoid(input: z.input<typeof voidSchema>): Promise<{ ok: true } | Fail> {
  const p = voidSchema.safeParse(input);
  if (!p.success) return { error: "reason" };
  if ((await role()) !== "admin") return { error: "forbidden" };
  const { data, error } = await (await createClient()).rpc("pos_void", { p_event: p.data.event, p_rehearsal: p.data.rehearsal, p_number: p.data.number, p_reason: p.data.reason });
  if (error || !data) return { error: "unavailable" };
  revalidatePath("/", "layout");
  return data;
}

export async function kasseReport(input: { event: string; rehearsal: boolean }): Promise<KasseReport | Fail> {
  const p = z.object(base).safeParse(input);
  if (!p.success || (await role()) !== "admin") return { error: "forbidden" };
  const [{ data, error }, admitted] = await Promise.all([
    (await createClient()).rpc("pos_report", { p_event: p.data.event, p_rehearsal: p.data.rehearsal }),
    ticketsAdmitted(p.data.event, p.data.rehearsal),
  ]);
  if (error || !data) return { error: "unavailable" };
  const report = data as KasseReport;
  report.admittedPersons += admitted;
  return report;
}

const tiersSchema = z.array(z.object({
  key: z.string().regex(/^[a-z0-9_]{1,20}$/), label: z.string().trim().min(1).max(40), from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  items: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,20}$/), label: z.string().trim().min(1).max(40), age: z.string().trim().max(40), cents: z.number().int().min(0).max(100000) })).min(1).max(10),
})).min(1).max(6);

export async function kasseSavePrices(input: { event: string; tiers: KasseTier[]; confirm: boolean }): Promise<{ ok: true } | Fail> {
  const p = z.object({ event: z.uuid(), tiers: tiersSchema, confirm: z.boolean() }).safeParse(input);
  if (!p.success) return { error: "invalid" };
  if ((await role()) !== "admin") return { error: "forbidden" };
  const db = await createClient();
  const saved = await db.rpc("pos_set_prices", { p_event: p.data.event, p_tiers: p.data.tiers });
  if (saved.error || !saved.data) return { error: "unavailable" };
  if ("error" in saved.data) return saved.data;
  if (p.data.confirm) {
    const confirmed = await db.rpc("pos_confirm_prices", { p_event: p.data.event });
    if (confirmed.error || !confirmed.data) return { error: "unavailable" };
    if ("error" in confirmed.data) return confirmed.data;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const cashOpenSchema = z.object({ ...base, number: z.number().int().positive(),persons:z.number().int().min(1).max(50).optional() });
/** Aufgerufene Nummer hat bar an der offenen Kasse bezahlt: Nummer abschließen, ohne Betrag (20261226140000_kasse_ohne_bar.sql) */
export async function kasseCashOpen(input: z.input<typeof cashOpenSchema>): Promise<{ ok: true; next: number | null;entryFrom?:number|string|null;entryTo?:number|string|null } | Fail> {
  const p = cashOpenSchema.safeParse(input);
  if (!p.success || !(await role())) return { error: "invalid" };
  const db=await createClient();const args={p_event:p.data.event,p_rehearsal:p.data.rehearsal};
  const flag=await db.rpc("entry_wait_enabled",args);
  if(flag.error&&flag.error.code!=="PGRST202")return {error:"unavailable"};
  if(flag.data===true&&!p.data.persons)return {error:"persons_required"};
  const { data,error } = flag.data===true ? await db.rpc("entry_wait_cash_paid",{...args,p_number:p.data.number,p_persons:p.data.persons}) : await db.rpc("pos_cash_open",{...args,p_number:p.data.number});
  if (error || !data) return { error: error?.code === "PGRST202" ? "missing" : error?.message?.includes("kasse_locked") ? "kasse_locked" : "unavailable" };
  if (data.ok && !p.data.rehearsal) pushDeskWait(p.data.event);
  return data;
}

const deskInput = z.object({ ...base, action: z.enum(["open","close","issue","next","miss","paid_call","paid_admit","paid_defer","paid_recall"]), number: z.number().int().positive().nullable(), request: z.uuid().nullable() });
export async function kasseDeskAction(input: z.input<typeof deskInput>): Promise<{ ok: true; number: number | null } | Fail> {
  const x = deskInput.safeParse(input);
  const who = await role();
  // Bezahlte Gruppen am Eingang aufrufen und abhaken gehört zur Einlasssteuerung: nur Admins
  if (!x.success || !who || who !== "admin" && (!x.data.rehearsal || x.data.action.startsWith("paid_"))) return { error: "forbidden" };
  const p = x.data;
  const db = await createClient();
  // Ein veralteter Steuerungs-Tab darf keine neue Nummer ohne privaten QR vergeben.
  if(p.action==="issue"){
    const flag=await db.rpc("desk_wait_enabled",{p_event:p.event,p_rehearsal:p.rehearsal});
    if(flag.data===true)return {error:"digital_wait_required"};
    if(flag.error && flag.error.code!=="PGRST202")return {error:"unavailable"};
  }
  const { data,error } = await db.rpc("pos_desk_action", { p_event:p.event, p_rehearsal:p.rehearsal, p_action:p.action, p_number:p.number, p_request:p.request });
  if(!error && data?.ok && !p.rehearsal && ["next","miss"].includes(p.action)) pushDeskWait(p.event);
  return error || !data ? { error:"unavailable" } : data;
}
/** Preise aller Kategorien für den Kassenrechner (ganzes Team); leer, solange keine Preise gespeichert sind */
export async function kasseTierList(event: string): Promise<KasseTier[]> {
  if (!z.uuid().safeParse(event).success || !(await role())) return [];
  const { data, error } = await (await createClient()).rpc("pos_prices", { p_event: event });
  return error || !data?.tiers ? [] : (data.tiers as KasseTier[]).filter((x) => x.items.length > 0);
}
export async function kassePrices(input: {event: string}): Promise<{ tiers: KasseTier[]; confirmedAt: string | null } | Fail> {
  const p = z.object({event:z.uuid()}).safeParse(input);
  if (!p.success || (await role())!=="admin") return {error:"forbidden"};
  const {data,error} = await (await createClient()).rpc("pos_prices",{p_event:p.data.event});
  return error || !data ? {error:"unavailable"} : data;
}
export async function kasseSetControl(input: {event: string; enable:boolean}): Promise<{ok:true} | Fail> {
  const p=z.object({event:z.uuid(),enable:z.boolean()}).safeParse(input);
  if (!p.success || (await role())!=="admin") return {error:"forbidden"};
  const {data,error}=await (await createClient()).rpc("pos_set_control",{p_event:p.data.event,p_enable:p.data.enable});
  return error||!data?{error:"unavailable"}:data;
}

export async function kasseEntryBlocks(input: { event:string; rehearsal:boolean }): Promise<KasseBlocks | Fail> {
  const x = z.object(base).safeParse(input);
  if (!x.success || (await role()) !== "admin") return {error:"forbidden"};
  const {data,error} = await (await createClient()).rpc("pos_entry_blocks",{p_event:x.data.event,p_rehearsal:x.data.rehearsal});
  return error || !data ? {error:"unavailable"} : data;
}

const blockCommand = z.object({...base,action:z.enum(["call","admit"]),
  value:z.number().int().min(1).max(2147483647),expected:z.number().int().min(0).max(2147483647)});
export async function kasseEntryBlockAction(input: z.input<typeof blockCommand>): Promise<{ok:true;number:number} | Fail> {
  const x = blockCommand.safeParse(input);
  if (!x.success || (await role()) !== "admin") return {error:"forbidden"};
  const {event,rehearsal,action,value,expected}=x.data;
  const {data,error} = await (await createClient()).rpc("pos_entry_block_action",{p_event:event,p_rehearsal:rehearsal,p_action:action,p_value:value,p_expected:expected});
  return error || !data ? {error:"unavailable"} : data;
}

const directTicketSchema=z.object({...base,code:z.string().trim().toUpperCase().regex(/^TK-[0-9]{6}-[0-9]{4}-[0-9]{2,3}-[0-9A-F]{12}$/),admit:z.boolean()});
export async function kasseDirectTicket(input:z.input<typeof directTicketSchema>):Promise<{ticketCode:string;persons:number;admitted:boolean} | Fail> {
  const x=directTicketSchema.safeParse(input);
  if (!x.success) return {error:"ticket_invalid"};
  if ((await role()) !== "admin") return {error:"forbidden"};
  const {event,rehearsal,code,admit}=x.data;
  const {data,error}=await (await createClient()).rpc("pos_direct_ticket",{p_event:event,p_rehearsal:rehearsal,p_code:code,p_admit:admit});
  return error||!data ? {error:"unavailable"} : data;
}

/** Probe neu starten: löscht nur Probedaten (die Funktion in der Datenbank kennt keinen Echtbetrieb) */
export async function kasseResetRehearsal(input: { event: string }): Promise<{ ok: true } | Fail> {
  const p = z.object({ event: z.uuid() }).safeParse(input);
  if (!p.success || !(await role())) return { error: "forbidden" };
  const { data, error } = await (await createClient()).rpc("pos_reset_rehearsal", { p_event: p.data.event });
  return error || !data ? { error: "unavailable" } : data;
}

const logSchema = z.object({ ...base, area: z.enum(["kasse", "einlass"]).nullable(), user: z.uuid().nullable(), before: z.number().int().positive().nullable() });

/** Protokoll: welches Konto hat an Tageskasse und Einlass was gemacht (nur Admins) */
export async function staffLog(input: z.input<typeof logSchema>): Promise<StaffLog | Fail> {
  const x = logSchema.safeParse(input);
  if (!x.success || (await role()) !== "admin") return { error: "forbidden" };
  const { event, rehearsal, area, user, before } = x.data;
  const { data, error } = await (await createClient()).rpc("staff_log_read", { p_event: event, p_rehearsal: rehearsal, p_area: area, p_user: user, p_before: before });
  return error || !data ? { error: "unavailable" } : data as StaffLog;
}
