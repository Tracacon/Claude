/** Isolated rehearsal only. Never pass an actual ticket or a provider response here. */
export const DEMO_PREFIX = "TRACACON-PROBE-V1:";
export const DEMO_TICKETS = [
  { id: "EA18", tier: "early", age: "adult", start: 600 },
  { id: "REG18", tier: "regular", age: "adult", start: 660 },
  { id: "REG12", tier: "regular", age: "youth", start: 660 },
  { id: "REG0", tier: "regular", age: "child", start: 660 },
  { id: "LATE18", tier: "late", age: "adult", start: 840 },
  { id: "VOID", tier: "early", age: "adult", start: 600, cancelled: true },
] as const;
export type DemoTicket = (typeof DEMO_TICKETS)[number];
export type Lane = 0 | 1;
export type Outcome = "waiting" | "accepted" | "tooEarly" | "duplicate" | "invalid" | "stopped" | "offline";
export type PublicResult = {
  status: Outcome;
  tier?: DemoTicket["tier"];
  age?: DemoTicket["age"];
  start?: number;
  firstLane?: Lane;
  at?: number;
};
export type DemoState = {
  minutes: number;
  open: boolean;
  online: boolean;
  used: Partial<Record<DemoTicket["id"], { lane: Lane; at: number }>>;
  results: [PublicResult, PublicResult];
};
export const initialDemo = (): DemoState => ({
  minutes: 600, open: true, online: true, used: {},
  results: [{ status: "waiting" }, { status: "waiting" }],
});
export type DemoAction =
  | { type: "scan"; code: string; lane: Lane; at: number }
  | { type: "time"; minutes: number }
  | { type: "open"; value: boolean }
  | { type: "online"; value: boolean }
  | { type: "reset" };

export function reduceDemo(state: DemoState, action: DemoAction): DemoState {
  if (action.type === "reset") return initialDemo();
  if (action.type === "time") {
    if (!Number.isInteger(action.minutes) || action.minutes < 0 || action.minutes >= 1440) return state;
    return { ...state, minutes: action.minutes, results: [{ status: "waiting" }, { status: "waiting" }] };
  }
  if (action.type === "open" || action.type === "online") {
    return { ...state, [action.type]: action.value, results: [{ status: "waiting" }, { status: "waiting" }] };
  }
  const { lane, code, at } = action;
  const ticket = DEMO_TICKETS.find(t => code === DEMO_PREFIX + t.id);
  let result: PublicResult = { status: "invalid", at };
  if (!state.online) result = { status: "offline", at };
  else if (!state.open) result = { status: "stopped", at };
  else if (ticket && !("cancelled" in ticket)) {
    const details = { tier: ticket.tier, age: ticket.age, start: ticket.start, at };
    const previous = state.used[ticket.id];
    result = previous ? { ...details, status: "duplicate", firstLane: previous.lane }
      : state.minutes < ticket.start ? { ...details, status: "tooEarly" }
      : { ...details, status: "accepted" };
  }
  const results: DemoState["results"] = [...state.results];
  results[lane] = result;
  return { ...state, results, used: result.status === "accepted" && ticket
    ? { ...state.used, [ticket.id]: { lane, at } } : state.used };
}

/** No ticket IDs, customer information, or raw QR payload can enter the display message. */
export function displayResult(state: DemoState, lane: Lane, now: number): PublicResult {
  if (!state.online) return { status: "offline" };
  if (!state.open) return { status: "stopped" };
  const result = state.results[lane];
  return result.at !== undefined && now - result.at >= 5000 ? { status: "waiting" } : result;
}

export type DisplayFrame = { type: "demo-frame"; lanes: [PublicResult, PublicResult] };
export function frameFor(state: DemoState, now: number): DisplayFrame {
  return { type: "demo-frame", lanes: [displayResult(state, 0, now), displayResult(state, 1, now)] };
}

export function printTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
