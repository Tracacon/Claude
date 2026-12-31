/**
 * Verbindung zwischen Team-Menü und Besuchermonitor auf demselben Rechner.
 * Der Monitor ist ein eigenes Fenster und läuft weiter, egal welche Seite im Menü offen ist. Das Menü fragt nach,
 * ob er da ist, und findet ihn nach jedem Seitenwechsel wieder. Der Einlassstand selbst kommt immer vom Server.
 */
export type MonitorKind = "einlass" | "kasse";
export type MonitorInfo = { event: string; probe: boolean; full: boolean; sound: "off" | "on" | "click"; offline: boolean };
export type MonitorMessage =
  | { type: "ask" | "bye" | "close" | "refused"; kind: MonitorKind }
  | { type: "here"; kind: MonitorKind; info: MonitorInfo }
  | { type: "show"; kind: MonitorKind; url: string }
  | { type: "times"; event: string };

export const MONITOR_CHANNEL = "tracacon-monitor";
export const MONITOR_FULLSCREEN = "tracacon-monitor-vollbild";
export const monitorName = (kind: MonitorKind) => `tracacon-monitor-${kind}`;

export function monitorChannel() {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(MONITOR_CHANNEL);
}
export function tellMonitors(message: MonitorMessage) {
  const channel = monitorChannel();
  channel?.postMessage(message);
  channel?.close();
}
/** Der Monitor wechselt nur auf Einlassseiten dieser App. */
export const isMonitorUrl = (url: unknown): url is string => typeof url === "string" && /^\/(de|en)\/einlass\/[0-9a-f-]{36}\?[a-z0-9=&]*$/i.test(url);

/** Einstellungen dieses Rechners, gemeinsam für Menü und Monitor. */
export type MonitorSettings = {
  sound: boolean; volume: number;
  /** ändert sich, wenn eine andere Musikdatei gewählt wurde */
  music: number; musicName: string | null;
  /** Probe: verstellte Uhr in Sekunden */
  shift: { event: string; seconds: number; at: number } | null;
  /** Reine Monitoranzeige: Ausgabe von Warteplätzen im geschlossenen Kassenmodus, pro Event/Probe. */
  deskNotice: { event: string; probe: boolean; at: number } | null;
  /** gewählter Bildschirm je Monitor, gezählt ohne den Bildschirm des Menüs */
  screens: Partial<Record<MonitorKind, number>>;
};
export const MONITOR_DEFAULTS: MonitorSettings = { sound: false, volume: 45, music: 0, musicName: null, shift: null, deskNotice: null, screens: {} };
const KEY = "tracacon.monitor";
const CHANGED = "tracacon:monitor";
/** Eine verstellte Probenuhr gilt nur für ein paar Stunden. */
const SHIFT_LASTS = 4 * 3600_000;

export function parseMonitorSettings(raw: string | null): MonitorSettings {
  try {
    const value = JSON.parse(raw ?? "{}") as Partial<MonitorSettings>;
    return {
      sound: value.sound === true,
      volume: typeof value.volume === "number" && value.volume >= 0 && value.volume <= 100 ? value.volume : MONITOR_DEFAULTS.volume,
      music: typeof value.music === "number" ? value.music : 0,
      musicName: typeof value.musicName === "string" ? value.musicName : null,
      shift: value.shift && Number.isFinite(value.shift.seconds) && Number.isFinite(value.shift.at) ? value.shift : null,
      deskNotice: value.deskNotice && typeof value.deskNotice.event === "string" && typeof value.deskNotice.probe === "boolean" && Number.isFinite(value.deskNotice.at) ? value.deskNotice : null,
      screens: value.screens && typeof value.screens === "object" ? value.screens : {},
    };
  } catch { return MONITOR_DEFAULTS; }
}
export function readMonitorSettings() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
export function saveMonitorSettings(change: Partial<MonitorSettings>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...parseMonitorSettings(readMonitorSettings()), ...change }));
    window.dispatchEvent(new Event(CHANGED));
  } catch { /* ohne Speicher bleiben die Standardwerte */ }
}
export function watchMonitorSettings(update: () => void) {
  window.addEventListener(CHANGED, update);
  window.addEventListener("storage", update);
  return () => { window.removeEventListener(CHANGED, update); window.removeEventListener("storage", update); };
}
export const activeShift = (settings: MonitorSettings, event: string, now: number) =>
  settings.shift?.event === event && now - settings.shift.at < SHIFT_LASTS ? settings.shift.seconds : null;

export const activeDeskNotice = (settings: MonitorSettings, event: string, probe: boolean, now: number) =>
  !!settings.deskNotice && settings.deskNotice.event === event && settings.deskNotice.probe === probe && now >= settings.deskNotice.at && now - settings.deskNotice.at < 12 * 3600_000;

type Output = Screen & { availLeft: number; availTop: number };
type ScreenDetails = { screens: readonly Output[]; currentScreen: Output };
type ManagedWindow = Window & { getScreenDetails?: () => Promise<ScreenDetails> };

/** Alle Bildschirme außer dem, auf dem das Menü liegt. Leer, wenn der Browser das nicht verrät. */
export async function otherScreens(): Promise<Output[]> {
  const current: ManagedWindow = window;
  if (!current.getScreenDetails || (window.screen as Screen & { isExtended?: boolean }).isExtended === false) return [];
  try {
    const details = await current.getScreenDetails();
    return details.screens.filter((s) => s !== details.currentScreen);
  } catch { return []; }
}
/** Zwei Monitore an einem Rechner: der Einlass nimmt den ersten freien Bildschirm, die Tageskasse den zweiten. */
export function pickScreen<T>(screens: readonly T[], kind: MonitorKind, chosen?: number): T | null {
  return screens[chosen ?? (kind === "kasse" ? 1 : 0)] ?? screens[0] ?? null;
}
