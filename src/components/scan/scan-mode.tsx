"use client";
/* eslint-disable @next/next/no-img-element -- Fotos aus der Kamera (nur im Browser) */

import { InlineIcon } from "@/components/area-icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Link } from "@/i18n/navigation";
import { guestCardPrices, scanCard, type ScanActionResult, type ScanError } from "@/lib/actions/cards";
import { lookUpCert } from "./slab-sales";
import { setScanLearning } from "@/lib/actions/scan-learning";
import { cardPricesMany } from "@/lib/actions/scan-save";
import { hasPriceSource } from "@/lib/card-game-pick";
import { hasMarket } from "@/lib/slab-market";
import { pricesFor, type CardPrices } from "@/lib/card-prices-shared";
import type { MyBinder } from "@/lib/binders";
import type { ScanHit } from "@/lib/card-scan";
import { decode } from "@/lib/image";
import {
  CARD_RATIO,
  POCKET_MIN_HEIGHT,
  POCKET_SEARCH,
  SIG_H,
  SIG_W,
  emptyPocket,
  detect,
  frameRect,
  initialDetector,
  markBlank,
  pocketQuads,
  sharpness,
  toGray,
  warpQuad,
  type DetectorState,
  type Point,
} from "@/lib/scan-detect";
import { leaveCamera, openCamera, parkCamera } from "@/lib/scan-camera";
import { listenForTouch, setSoundOn, signal, soundOn, unlockSound } from "@/lib/scan-signal";
import { PAGE_SURE, findPage } from "@/lib/scan-page";
import { appendGray, cardFromFile, cardShot, findCardIn, grayForMatch } from "./gray";
import { GuestCounter, GuestWall, guestAccountHref } from "./guest-offer";
import { ScanPriceCheck } from "./scan-prices";
import { ScanReview } from "./scan-review";
import { SlabForm } from "./scan-slab";
import type { Slab } from "@/lib/slab";
import { joinSides } from "@/lib/slab";
import { slabQrIn, slabQrInFile, useStationQr } from "./station-qr";
import { QUICK_LANGUAGES, QUICK_VARIANTS, loadStack, saveStack, type ItemTiming, type ScanItem, type ScanStack } from "./scan-types";

type Phase = "intro" | "live" | "pagePhoto" | "corners" | "pageScan" | "slab" | "review";
type Quad = [Point, Point, Point, Point];

/** Seitenverhältnis einer Binder-Seite mit 3 × 3 Fächern */
const PAGE_RATIO = (3 * 63) / (3 * 88);
const MAX_QUEUE = 4;
/** So viele Karten werden gleichzeitig erkannt (die nächste Karte muss nicht warten) */
const PARALLEL = 3;
const TICK_MS = 140;
/** Pro Karte so viele Bilder kurz nacheinander; das schärfste geht an die Bilderkennung */
const SHOTS = 3;
const SHOT_GAP_MS = 70;
/** Längste Seite des Kartenfotos und Breite der Nahaufnahme vom unteren Rand (Kürzel und Nummer) */
const MAIN_MAX = 800;
const DETAIL_MAX_W = 1200;
/** Unterer Teil der Karte, in dem Kürzel und Nummer stehen */
const DETAIL_FROM = 0.78;
/** Größenvorgaben passend zum Server (src/lib/actions/cards.ts) */
const MAIN_BYTES = 900_000;
const DETAIL_BYTES = 500_000;
const LABEL_BYTES = 400_000;
/** Rand um den Rahmen für das Kartenfoto ohne Umriss (Anteil je Seite) */
const FRAME_MARGIN = 0.06;
/** Rand um den Rahmen für die Umriss-Suche (Anteil je Seite) */
const SEARCH_MARGIN = 0.2;
/** Mindesthöhe der Karte im Suchbereich: wie bisher gut ein Drittel der Rahmenhöhe (0,28 × 1,4 ≈ 0,39) */
const SEARCH_MIN_HEIGHT = 0.28;
/** Bildgröße der Karte beim Scannen einer Binder-Seite (Breite in Bildpunkten) */
const POCKET_W = 720;

/** Aktuelle Zeit in ms für die Tempo-Messung (nur in Ereignissen und Abläufen aufgerufen, nie beim Zeichnen) */
const now = () => Date.now();
/** Preis-Check: So lange bleibt die Kamera beim Ansehen des Preises bereit, danach geht sie ganz aus (Akku, Privatsphäre) */
const HOLD_MS = 120_000;
/** So lange auf eine Erkennung warten; danach gilt sie als fehlgeschlagen, sonst steht der Scanner bei schlechtem Netz still */
const SCAN_TIMEOUT_MS = 45_000;
/** Nach „Abbrechen“ bei der Binder-Seite: so lange auf schon begonnene Fächer warten */
const STOP_GRACE_MS = 6000;
/** Nach „Nächste Karte“ kurz warten, damit man die alte Karte wegnehmen kann (jeder Scan zählt) */
const NEXT_PAUSE_MS = 800;
const newKey = () => Math.random().toString(36).slice(2, 10);

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
const toBlob = (c: HTMLCanvasElement, q = 0.85) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", q));
/** Zeichenfläche leeren: gibt den Speicher sofort frei (iPhone erlaubt insgesamt nur wenig) */
function release(...cs: (HTMLCanvasElement | null | undefined)[]) {
  for (const c of cs) {
    if (c) {
      c.width = 0;
      c.height = 0;
    }
  }
}
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** Antwort innerhalb von SCAN_TIMEOUT_MS, sonst Fehler */
function inTime<T>(answer: Promise<T>): Promise<T> {
  let id = 0;
  const late = new Promise<never>((_, reject) => {
    id = window.setTimeout(() => reject(new Error("timeout")), SCAN_TIMEOUT_MS);
  });
  return Promise.race([answer, late]).finally(() => window.clearTimeout(id));
}

/** Als JPEG speichern, bei Bedarf mit etwas mehr Kompression, damit die Größenvorgabe passt */
async function toBlobUnder(c: HTMLCanvasElement, maxBytes: number) {
  let blob = await toBlob(c, 0.9);
  for (const q of [0.8, 0.7, 0.6]) {
    if (blob.size <= maxBytes) break;
    blob = await toBlob(c, q);
  }
  return blob;
}

/** Ausschnitt (sx, sy, sw, sh) eines Bildes kopieren, dabei um den Faktor scale verkleinern */
function cropTo(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, scale: number) {
  const c = canvasOf(sw * scale, sh * scale);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

/** Schärfe eines Ausschnitts messen (auf höchstens 600 Bildpunkte Breite verkleinert) */
function sharpnessOf(src: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const c = cropTo(src, x, y, w, h, Math.min(1, 600 / w));
  const data = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  const cw = c.width;
  const ch = c.height;
  release(c);
  return sharpness(toGray(data), cw, ch);
}

/** Nahaufnahme vom unteren Rand einer Karte: Kürzel und Nummer in voller Auflösung */
function detailOf(src: HTMLCanvasElement, cardTop: number, cardHeight: number) {
  const y = Math.max(0, cardTop + cardHeight * DETAIL_FROM);
  const h = Math.max(1, src.height - y);
  return cropTo(src, 0, y, src.width, h, Math.min(1, DETAIL_MAX_W / src.width));
}

/** Ein Fach erkennen: eigene Adresse statt Server-Aktion, damit mehrere Fächer gleichzeitig laufen (siehe route.ts) */
async function scanPocketPhoto(locale: string, body: FormData): Promise<ScanActionResult> {
  try {
    const r = await fetch(`/${locale}/scannen/fach`, { method: "POST", body });
    if (r.ok) return (await r.json()) as ScanActionResult;
  } catch {
    // keine Verbindung
  }
  return { error: "scan_failed", left: null };
}

/** Eine fotografierte Karte, die auf die Erkennung wartet (shot/queued: Zeitpunkte für die Tempo-Messung) */
const PostComposer = dynamic(() => import("@/app/[locale]/beitrag/neu/composer").then(m=>m.PostComposer), { ssr:false });

type Job = { blob: Blob; detail: Blob | null; label: Blob | null; gray: ReturnType<typeof grayForMatch> | null; thumb: string; sig: Uint8ClampedArray; shot: number; queued: number };

type ImageCaptureLike = { takePhoto(): Promise<Blob> };

/** Großer Haken über dem Bild, sobald eine Karte erkannt ist (gelb: bitte prüfen, rot: nicht erkannt). Blendet sich selbst aus */
type Seen = { n: number; kind: "ok" | "check" | "fail"; name: string };
function SeenSignal({ seen, onDone }: { seen: Seen | null; onDone: () => void }) {
  const t = useTranslations("ScanMode");
  if (!seen) return null;
  const color = seen.kind === "ok" ? "border-ok text-ok" : seen.kind === "check" ? "border-sun text-sun" : "border-danger text-danger";
  return (
    <div key={seen.n} onAnimationEnd={onDone} data-testid="scan-seen" data-kind={seen.kind} aria-hidden className={`scan-seen pointer-events-none fixed inset-0 z-[60] flex items-center justify-center border-[10px] ${color}`}>
      <div className="flex max-w-[75%] flex-col items-center gap-2 rounded-3xl bg-black/85 px-6 py-5 text-center">
        <svg viewBox="0 0 24 24" className="size-20" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          {seen.kind === "fail" ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 12.5l5.5 5.5L20 7" />}
        </svg>
        <p className="text-lg font-bold leading-tight text-white">{seen.kind === "fail" ? t("unknown") : seen.name}</p>
        {seen.kind === "check" && <p className="text-sm font-bold">{t("check")}</p>}
      </div>
    </div>
  );
}

export type ScanModeProps = {
  userId: string;
  privateProfile: boolean;
  /** price: Preis-Check – Karten scannen und Preise ansehen, ohne sie zu speichern */
  mode: "cards" | "page" | "price";
  /** Beim Wischen nur den Scanner-Einstieg zeigen, Kamera erst bewusst starten. */
  startIntro?: boolean;
  binders: MyBinder[];
  binder: string | null;
  /** Gewünschtes Fach (aus einem leeren Fach im Binder) */
  pocket: number | null;
  /** Belegte Fächer je Binder, um eine freie Seite vorzuschlagen; null = konnten nicht geladen werden */
  occupied: Record<string, number[]> | null;
  left: number | null;
  /** left ist das Scan-Guthaben (Mitglied) statt der Tagesgrenze (Team/Admin) */
  credit?: boolean;
  handHref: string;
  /** Ohne Konto: Preis-Check mit Gratis-Scans, left = so viele sind noch übrig */
  guest?: boolean;
  /** Zeitlich begrenzter Preischeck über den Messe-QR; keine persönlichen Scan-Credits. */
  messe?: boolean;
  /** Darf der Scanner aus meinen Fotos lernen? null = noch nicht gefragt (Migration 20261211190000) */
  learning?: boolean | null;
};

/**
 * Scan-Modus: Die Kamera läuft dauerhaft. Liegt eine neue Karte ruhig im Rahmen, macht die App
 * ein Foto und lässt es erkennen – passend für eine Kartenrutsche. Alternativ: ganze Binder-Seite.
 * Am Ende werden alle Karten geprüft und gemeinsam gespeichert.
 */
export function ScanMode(props: ScanModeProps) {
  const t = useTranslations("ScanMode");
  const tErr = useTranslations("Scan.error");
  const tGuest = useTranslations("GuestScan");
  const tSlab = useTranslations("Slab");
  const tVariant = useTranslations("Variant");
  const format = useFormatter();
  const locale = useLocale();
  const [stack, setStackState] = useState<ScanStack>(() => {
    const saved = loadStack(props.mode);
    if (saved && saved.mode === props.mode && saved.items.length > 0) return saved;
    return { mode: props.mode, binder: props.binder, items: [] };
  });
  // Karten scannen: Kamera startet sofort (Startseite nur, wenn die Kamera nicht geht). Binder-Seite: erst Seite wählen.
  const [phase, setPhase] = useState<Phase>(!props.startIntro && props.mode !== "page" && props.left !== 0 ? "live" : "intro");
  /** Preis-Check: Karten doch in die Sammlung übernehmen (dann die normale Übersicht zum Speichern) */
  const [collect, setCollect] = useState(false);
  // Current real scan image, kept only in memory. Never reuse a previous
  // account's sessionStorage thumbnail or a catalog image as a shared photo.
  const sharePhoto = useRef<{key:string;file:File}|null>(null);
  const [share,setShare] = useState<{file?:File;caption:string}|null>(null);
  const tFeed=useTranslations("Feed");
  const priceMode = props.mode === "price";
  /** Etikett von Slabs mitschicken: nur Preis-Check, nicht beim Messe-Preischeck (dort reicht die KI-Freigabe nur für die Karte) */
  const readLabels = priceMode && !props.messe;
  const [left, setLeft] = useState<number | null>(props.left);
  const [error, setError] = useState<ScanError | "camera" | null>(null);
  const [status, setStatus] = useState<{ kind: "wait" | "shot" | "reading" | "ok" | "none"; text?: string }>({ kind: "wait" });
  /** Zählt die Fotos; jede Änderung lässt den Rahmen kurz aufblitzen */
  const [flash, setFlash] = useState(0);
  const [busy, setBusy] = useState(0);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [page, setPage] = useState(() => firstFreePage(props.occupied?.[props.binder ?? ""] ?? []));
  const [photo, setPhoto] = useState<{ url: string; width: number; height: number; data: ImageData } | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  /** Hat die App die Karten auf dem Foto selbst gefunden? Dann muss man die Ecken nicht verschieben */
  const [pageFound, setPageFound] = useState(false);
  const [cells, setCells] = useState<("wait" | "reading" | "ok" | "empty" | "none")[]>([]);
  /** Binder-Seite: Fächer, die wegen eines Fehlers (z. B. Guthaben leer) nicht gescannt wurden */
  const [pageRest, setPageRest] = useState(0);
  /** „Abbrechen“ bei der Binder-Seite gedrückt */
  const [stopping, setStopping] = useState(false);
  const cancelPage = useRef<() => void>(() => undefined);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const detector = useRef<DetectorState>(initialDetector());
  const queue = useRef<Job[]>([]);
  const running = useRef(0);
  const capturing = useRef(false);
  const stopped = useRef(false);
  const firstPocket = useRef<number | null>(props.pocket);
  const [sound, setSound] = useState(true);
  const [seen, setSeen] = useState<Seen | null>(null);
  const seenCount = useRef(0);
  const showSeen = (kind: Seen["kind"], name = "") => setSeen({ n: ++seenCount.current, kind, name });
  // Jede Berührung im Scanner weckt den Ton (iPhone schaltet ihn nach Kamera oder App-Wechsel wieder stumm)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- die Einstellung liegt nur im Browser
    setSound(soundOn());
    return listenForTouch();
  }, []);
  /** Liegt gerade eine Karte im Rahmen? (Rahmen wird grün) */
  const [cardSeen, setCardSeen] = useState(false);
  /** Variante für die nächsten Karten (wie der Foil-Schalter großer Scan-Apps); Ref, weil die Erkennung im Hintergrund läuft */
  const [nextVariant, setNextVariantState] = useState<string | null>(null);
  const nextVariantRef = useRef<string | null>(null);
  const setNextVariant = (v: string | null) => {
    nextVariantRef.current = v;
    setNextVariantState(v);
  };
  /** Pause: Kamera bleibt an, es wird aber nichts fotografiert (z. B. beim Sortieren) */
  const [paused, setPausedState] = useState(false);
  const pausedRef = useRef(false);
  const setPaused = (p: boolean) => {
    pausedRef.current = p;
    setPausedState(p);
    if (p) setCardSeen(false);
  };
  /** Lernen aus Fotos: einmal fragen, Antwort gilt sofort für die nächsten Scans (Ref, weil die Erkennung im Hintergrund läuft) */
  const [learning, setLearning] = useState<boolean | null>(props.learning ?? null);
  const learningRef = useRef(props.learning === true);
  const answerLearning = (allowed: boolean) => {
    learningRef.current = allowed;
    setLearning(allowed);
    void setScanLearning(allowed).catch(() => undefined);
  };
  /** Foto zum Lernen mitschicken? Nicht im Preis-Check: Dort wird fast nie etwas bestätigt */
  const appendLearn = (fd: FormData) => {
    if (learningRef.current && !priceMode) fd.set("learn", "1");
  };
  /** Cardmarket-Preise der erkannten Karten (für Preis der letzten Karte und Gesamtwert) */
  const [prices, setPrices] = useState<Record<string, CardPrices | null>>({});

  const setStack = useCallback((s: ScanStack | ((old: ScanStack) => ScanStack)) => {
    setStackState((old) => {
      const next = typeof s === "function" ? s(old) : s;
      saveStack(next);
      return next;
    });
  }, []);

  const defaultLanguage = (l: string | null) => (l && (QUICK_LANGUAGES as readonly string[]).includes(l) ? l : locale === "de" ? "de" : "en");

  // --- Kamera -------------------------------------------------------------------------
  /** Zählt mit, damit eine erst spät erlaubte Kamera nach dem Verlassen nicht doch noch angeht */
  const cameraRun = useRef(0);
  /** Preis-Check: Kamera ist nur angehalten (kein Bild), solange der Preis zu sehen ist */
  const held = useRef(false);
  /** Vorher wird nicht automatisch fotografiert (siehe NEXT_PAUSE_MS) */
  const notBefore = useRef(0);

  /** leave: kein weiterer Scan in Sicht (Scanner verlassen), sonst nur anhalten, damit das Handy nicht wieder fragt */
  const stopCamera = useCallback((leave = false) => {
    cameraRun.current++;
    held.current = false;
    stream.current = null;
    if (leave) leaveCamera();
    else parkCamera();
  }, []);

  /** Kamera anhalten statt beenden: Sonst fragt das iPhone bei der nächsten Karte womöglich wieder um Erlaubnis */
  const holdCamera = useCallback(() => {
    held.current = true;
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    // Licht aus, solange nicht gescannt wird
    if (track.getSettings?.().torch) {
      void track.applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] }).catch(() => undefined);
    }
    setTorch((old) => (old === null ? null : false));
    track.enabled = false;
  }, []);

  /** Angehaltene Kamera weiterlaufen lassen. false = nicht mehr brauchbar, dann neu starten */
  const resumeCamera = useCallback(() => {
    const track = stream.current?.getVideoTracks()[0];
    if (!held.current || !track || track.readyState !== "live" || track.muted) return false;
    held.current = false;
    track.enabled = true;
    return true;
  }, []);

  /** Das Kamerabild erscheint nach jedem Preis neu auf der Seite: laufende Kamera gleich wieder anschließen */
  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    video.current = el;
    if (el && stream.current) {
      el.srcObject = stream.current;
      void el.play().catch(() => undefined);
    }
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    const run = ++cameraRun.current;
    try {
      const s = await openCamera({
        // Hoch aufgelöst (bis 2560 × 1440), damit die kleine Schrift lesbar ist – 4K ist auf vielen Handys zu schwer
        video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } },
        audio: false,
      });
      // Inzwischen geschlossen oder verlassen: openCamera hält sie dann selbst an
      if (run !== cameraRun.current) return true;
      stream.current = s;
      const track = s.getVideoTracks()[0];
      // Karte wurde währenddessen schon erkannt (Foto aus der Kamera-App): angehalten lassen
      if (held.current) track.enabled = false;
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
      setTorch(caps.torch ? false : null);
      // Wo möglich: Kamera stellt laufend scharf (manche Android-Handys tun das sonst nicht)
      if (caps.focusMode?.includes("continuous")) {
        await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
      }
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
      }
      return true;
    } catch {
      if (run !== cameraRun.current) return true;
      setError("camera");
      return false;
    }
  }, []);

  // Verlassen: nichts weiter scannen (sonst verbraucht die Binder-Seite im Hintergrund Scans), Kamera aus
  useEffect(() => () => {
    stopped.current = true;
    stopCamera(true);
  }, [stopCamera]);

  // App im Hintergrund oder Bildschirm gesperrt: Kamera aus. Beim Zurückkommen läuft derselbe Scan weiter.
  /** Gesetzt, solange das Kamerabild fehlt oder gerade erst wiederkommt: dann nicht automatisch fotografieren */
  const away = useRef(false);
  const needsPicture = phase === "live" || phase === "pagePhoto";
  useEffect(() => {
    const change = () => {
      if (document.hidden) {
        if (!stream.current && !needsPicture) return;
        away.current = needsPicture;
        stopCamera(true);
      } else if (needsPicture && away.current) {
        void startCamera().then((ok) => {
          notBefore.current = now() + NEXT_PAUSE_MS;
          away.current = false;
          if (!ok) setPhase("intro");
        });
      }
    };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, [needsPicture, startCamera, stopCamera]);

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  }

  // --- Bild aus dem Kartenrahmen ------------------------------------------------------
  /** Rahmen plus Rand (Anteil margin je Seite), auf das Kamerabild begrenzt */
  function grabFrame(margin = FRAME_MARGIN) {
    const v = video.current;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    const r = frameRect(v.videoWidth, v.videoHeight);
    const around = (m: number) => {
      const x0 = Math.max(0, r.x - r.w * m);
      const y0 = Math.max(0, r.y - r.h * m);
      const x1 = Math.min(v.videoWidth, r.x + r.w * (1 + m));
      const y1 = Math.min(v.videoHeight, r.y + r.h * (1 + m));
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };
    // search: großzügiger Bereich für die Umriss-Suche – wer die Karte von Hand hält, hält sie oft näher als den Rahmen
    return { v, ...around(margin), inner: r, search: around(SEARCH_MARGIN) };
  }

  function signature() {
    const f = grabFrame(0);
    if (!f) return null;
    const c = canvasOf(SIG_W, SIG_H);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(f.v, f.inner.x, f.inner.y, f.inner.w, f.inner.h, 0, 0, SIG_W, SIG_H);
    return toGray(g.getImageData(0, 0, SIG_W, SIG_H).data);
  }

  const [qrSlab, setQrSlab] = useState<Slab | null>(null);
  /** Rückseite gelesen, jetzt fehlt die Vorderseite (Ref, weil Kamera und Erkennung im Hintergrund laufen) */
  const backRef = useRef<Slab | null>(null);
  const [waitFront, setWaitFront] = useState<Slab | null>(null);
  const setBack = (slab: Slab | null) => {
    backRef.current = slab;
    setWaitFront(slab);
  };
  /** Noch dieselbe Rückseite im Bild, während die App auf die Vorderseite wartet? */
  const sameBack = (slab: Slab) => slab.company === backRef.current?.company && slab.cert === backRef.current.cert;

  /** Abfrage zur Nummer läuft; die Zahl verwirft Antworten, die zu spät kommen (schon umgedreht, zurück oder getippt) */
  const [looking, setLooking] = useState(false);
  const lookup = useRef(0);
  const dropLookup = () => {
    lookup.current++;
    setLooking(false);
  };

  /** Karte zur Nummer bekannt (PSA oder Anbieter der Verkäufe): Dann reicht der QR-Code. Sonst bleibt die Ansicht mit „Vorderseite scannen“ */
  async function lookUpQr(slab: Slab | null) {
    dropLookup();
    if (!slab || !hasMarket(slab) || props.guest || props.messe) return;
    const id = lookup.current;
    setLooking(true);
    const r = await lookUpCert(slab).catch(() => null);
    if (id !== lookup.current) return;
    setLooking(false);
    if (r?.slab) showSlab(r.slab, r.hits);
  }

  /** Ergebnis für einen Slab ohne Foto: von Hand eingegeben oder zur Nummer nachgeschlagen */
  function showSlab(slab: Slab, hits: ScanHit[] = []) {
    sharePhoto.current = null;
    setStack((s) => ({ ...s, items: [{ key: newKey(), thumb: null, reading: null, hits, picked: hits.length > 0 ? 0 : -1, sure: hits.length === 1, language: slab.language, variant: null, condition: null, quantity: 1, pocket: null, slab }] }));
    setPhase("review");
  }

  /** slab: Firma und Nummer vom QR-Code auf der Rückseite; die Karte erkennt danach der Scan der Vorderseite (oder man tippt sie ein) */
  function showSlabForm(slab: Slab | null) {
    setQrSlab(slab);
    setBack(null);
    void lookUpQr(slab);
    stopped.current = true;
    setError(null);
    holdCamera();
    setPhase("slab");
  }

  /**
   * Karte fotografieren: mehrere Bilder kurz nacheinander in voller Auflösung, das schärfste gewinnt
   * (gemessen am unteren Rand, wo die kleine Schrift steht). Dazu eine Nahaufnahme dieses Rands.
   */
  async function capture(sig: Uint8ClampedArray) {
    if (capturing.current) return;
    capturing.current = true;
    const shotStart = now();
    let best: { main: HTMLCanvasElement; detail: HTMLCanvasElement; label: HTMLCanvasElement | null; score: number } | null = null;
    try {
      // Rückseite eines Slabs: Der QR-Code nennt Firma und Nummer, dann braucht es kein Foto und keinen Scan
      const v = priceMode ? video.current : null;
      const slab = v?.videoWidth ? await slabQrIn(v, v.videoWidth, v.videoHeight, [640]) : null;
      if (slab && sameBack(slab)) return;
      if (slab && !stopped.current) return showSlabForm(slab);
      for (let i = 0; i < SHOTS && !stopped.current; i++) {
        if (i > 0) await sleep(SHOT_GAP_MS);
        const f = grabFrame();
        if (!f) continue;
        // Karte am Umriss ausschneiden (großzügig gesucht), dazu ihr unterer Rand (Kürzel und Nummer) in voller Auflösung.
        // Ohne Umriss (z. B. von Hand ausgelöst): der Rahmen mit etwas Rand.
        const s = f.search;
        const shot = cardShot(f.v, s.x, s.y, s.w, s.h, { card: MAIN_MAX, edge: DETAIL_MAX_W }, {
          fallback: { x: f.x, y: f.y, w: f.w, h: f.h },
          minHeight: SEARCH_MIN_HEIGHT,
          label: readLabels ? { width: f.v.videoWidth, height: f.v.videoHeight } : undefined,
        });
        const score = sharpnessOf(shot.edge, 0, 0, shot.edge.width, shot.edge.height);
        if (best && score <= best.score) {
          release(shot.card, shot.edge, shot.label);
          continue;
        }
        if (best) release(best.main, best.detail, best.label);
        best = { main: shot.card, detail: shot.edge, label: shot.label, score };
      }
      if (!best || stopped.current) return;
      // Foto ist im Kasten: sofort Bescheid geben, die nächste Karte kann kommen (Erkennung läuft im Hintergrund)
      signal("shot");
      setFlash((n) => n + 1);
      setStatus({ kind: "shot" });
      const thumbC = cropTo(best.main, 0, 0, best.main.width, best.main.height, 90 / best.main.width);
      const thumb = thumbC.toDataURL("image/jpeg", 0.6);
      release(thumbC);
      // Graustufenbild für den Bildvergleich (Feinvergleich auf dem Server)
      const gray = grayForMatch(best.main);
      const [blob, detailBlob, label] = await Promise.all([toBlobUnder(best.main, MAIN_BYTES), toBlobUnder(best.detail, DETAIL_BYTES), best.label && toBlobUnder(best.label, LABEL_BYTES)]);
      queue.current.push({ blob, detail: detailBlob, label, gray, thumb, sig, shot: now() - shotStart, queued: now() });
      setBusy(queue.current.length + running.current);
      void work();
    } catch (e) {
      // Fehler beim Fotografieren nicht verschlucken: anzeigen und weiter scannen
      console.error("Scan-Modus: Foto", e);
      setStatus({ kind: "none" });
    } finally {
      if (best) release(best.main, best.detail, best.label);
      capturing.current = false;
    }
  }

  /**
   * Foto mit der Kamera-App des Handys (volle Qualität, Autofokus – die kleine Nummer ist lesbar).
   * Karte im Foto suchen, ausschneiden und wie ein Foto aus der Vorschau erkennen lassen.
   */
  async function fromCameraApp(file: File | undefined) {
    if (!file || capturing.current || priceBusy()) return;
    capturing.current = true;
    try {
      const slab = priceMode ? await slabQrInFile(file) : null;
      if (slab) return showSlabForm(slab);
      const shot = await cardFromFile(file, MAIN_MAX, DETAIL_MAX_W, { label: readLabels });
      if (!shot) {
        setError("scan_image_invalid");
        return;
      }
      try {
        const thumbC = cropTo(shot.card, 0, 0, shot.card.width, shot.card.height, 90 / shot.card.width);
        const thumb = thumbC.toDataURL("image/jpeg", 0.6);
        release(thumbC);
        const gray = grayForMatch(shot.card);
        const [blob, detail, label] = await Promise.all([toBlobUnder(shot.card, MAIN_BYTES), toBlobUnder(shot.edge, DETAIL_BYTES), shot.label && toBlobUnder(shot.label, LABEL_BYTES)]);
        queue.current.push({ blob, detail, label, gray, thumb, sig: new Uint8ClampedArray(SIG_W * SIG_H), shot: 0, queued: now() });
        setBusy(queue.current.length + running.current);
        void work();
      } finally {
        release(shot.card, shot.edge, shot.label);
      }
    } finally {
      capturing.current = false;
      // Manche Handys beenden die Vorschau, während die Kamera-App offen ist: dann neu starten
      if (!stopped.current && stream.current?.getVideoTracks()[0]?.readyState === "ended") void startCamera();
    }
  }

  /**
   * Von Hand auslösen (runder Knopf): sofort fotografieren, auch ohne erkannten Umriss – z. B. wenn die Hand ein
   * Stück der Karte verdeckt. Diese Karte gilt danach als gescannt und wird nicht gleich noch einmal fotografiert.
   */
  function shootNow() {
    unlockSound();
    if (priceBusy()) return;
    const sig = signature();
    if (!sig || capturing.current || queue.current.length >= MAX_QUEUE) return;
    detector.current = { ...detector.current, lastScanned: sig, changed: false, moved: false, stillCount: 0 };
    void capture(sig);
  }

  /** Preis-Check: Solange eine Karte erkannt wird, kein weiteres Foto (immer nur eine Karte) */
  function priceBusy() {
    return priceMode && (capturing.current || queue.current.length > 0 || running.current > 0);
  }

  // --- Erkennung nacheinander abarbeiten ----------------------------------------------
  /** Warteschlange abarbeiten: bis zu PARALLEL Karten gleichzeitig */
  function work() {
    while (queue.current.length > 0 && running.current < PARALLEL && !stopped.current) {
      const job = queue.current.shift()!;
      running.current++;
      setBusy(queue.current.length + running.current);
      setStatus((s) => (s.kind === "shot" ? s : { kind: "reading" }));
      void recognize(job).finally(() => {
        running.current--;
        setBusy(queue.current.length + running.current);
        work();
      });
    }
  }

  async function recognize(job: Job) {
    const fd = new FormData();
    fd.set("photo", job.blob, "karte.jpg");
    if (job.detail && job.detail.size <= DETAIL_BYTES) fd.set("detail", job.detail, "rand.jpg");
    if (job.label && job.label.size <= LABEL_BYTES) fd.set("label", job.label, "etikett.jpg");
    appendGray(fd, job.gray);
    appendLearn(fd);
    // Preis-Check erkennt auch One Piece
    if (priceMode) fd.set("modus", "preis");
    if (props.messe && priceMode) fd.set("messe", "1");
    const sent = now();
    let r: ScanActionResult = await inTime(scanCard(fd)).catch(() => ({ error: "scan_failed" as const, left: null }));
    // Admission was explicitly rejected BEFORE any recognition, so retrying is safe.
    // A provider error or a throttled AI fallback is never automatically retried.
    for (let retry = 0; props.messe && "error" in r && r.error === "messe_scan_wait" && retry < 2 && !stopped.current; retry++) {
      setStatus({ kind: "reading", text: tGuest("messeWaiting") });
      await sleep(2500 + (crypto.getRandomValues(new Uint16Array(1))[0] / 65535) * 3500);
      if (stopped.current) return;
      r = await inTime(scanCard(fd)).catch(() => ({ error: "scan_failed" as const, left: null }));
    }
    const timing: ItemTiming = { shot: job.shot, wait: sent - job.queued, request: now() - sent, server: r.timing ?? null };
    if (stopped.current && "error" in r) return;
    if (r.left !== null) setLeft(r.left);
    if ("error" in r) {
      if (r.error === "scan_unreadable") {
        detector.current = markBlank(detector.current, job.sig);
        setStatus({ kind: "none" });
        return;
      }
      if (r.error === "scan_limit_reached" || r.error === "scan_busy" || r.error === "scan_credit_empty" || r.error === "guest_scan_empty" || r.error === "guest_scan_busy" || r.error === "messe_scan_busy" || r.error === "messe_scan_wait" || r.error === "messe_scan_full" || r.error === "messe_scan_guest_empty" || r.error === "messe_scan_closed" || r.error === "scan_unavailable" || r.error === "not_authenticated") {
        setError(r.error);
        stopLive();
        return;
      }
      signal("fail");
      showSeen("fail");
      setStatus({ kind: "none" });
      return;
    }
    const m = r.match;
    const hit = m.hits[0];
    const slab = backRef.current ? joinSides(backRef.current, r.slab) : r.slab;
    const item: ScanItem = {
      key: newKey(),
      thumb: job.thumb,
      reading: m.reading,
      hits: m.hits,
      picked: hit ? 0 : -1,
      sure: m.sure,
      // Slab: Die Etiketten nennen eine Sprache nur bei nicht englischen Karten
      language: r.slab ? (r.slab.language ?? "en") : defaultLanguage(m.reading.language),
      variant: nextVariantRef.current,
      condition: null,
      quantity: 1,
      pocket: firstPocket.current,
      learn: r.learn,
      timing,
      slab,
    };
    firstPocket.current = null;
    if (priceMode) {
      // Preis-Check: immer nur eine Karte. Erkannt → Kamera anhalten und sofort der Preis (Variante, Zustand, Sprache änderbar).
      // Nicht erkannt → weiter scannen.
      if (!hit && !r.slab) {
        signal("fail");
        showSeen("fail");
        setStatus({ kind: "none" });
        return;
      }
      signal("ok");
      showSeen(m.sure ? "ok" : "check", [slab && [slab.company, slab.grade].filter(Boolean).join(" "), hit ? nameOf(hit) : r.slab?.name].filter(Boolean).join(" · "));
      setBack(null);
      sharePhoto.current={key:item.key,file:new File([job.blob],"Scan-Karte.jpg",{type:"image/jpeg"})};
      setStack((s) => ({ ...s, items: [{ ...item, variant: null }] }));
      stopped.current = true;
      queue.current = [];
      // Diese Karte gilt als gescannt: bleibt sie liegen, wird sie bei „Nächste Karte“ nicht noch einmal gezählt
      detector.current = { ...initialDetector(), lastScanned: job.sig, changed: false };
      holdCamera();
      setPhase("review");
      return;
    }
    setStack((s) => ({ ...s, items: [...s.items, item] }));
    signal(hit ? "ok" : "fail");
    showSeen(!hit ? "fail" : m.sure ? "ok" : "check", hit ? nameOf(hit) : "");
    setStatus({ kind: hit ? "ok" : "none", text: hit ? nameOf(hit) : undefined });
  }

  const nameOf = (h: ScanHit) => (locale === "de" ? h.name : (h.name_en ?? h.name));
  const hitOf = (it: ScanItem): ScanHit | null => (it.picked >= 0 ? (it.hits[it.picked] ?? null) : null);

  // Preise der erkannten Karten nachladen (eine Abfrage je neuer Karte)
  // One Piece und Karten aus der offiziellen japanischen Liste haben keine Preise (nur der Link zu Cardmarket)
  const priceIds = useMemo(() => [...new Set(stack.items.map((it) => hitOf(it)?.id).filter((x): x is string => !!x && hasPriceSource(x)))], [stack.items]);
  const missingKey = priceIds.filter((id) => !(id in prices)).join(",");
  useEffect(() => {
    if (!missingKey) return;
    let live = true;
    const ids = missingKey.split(",");
    (props.guest
      ? guestCardPrices(ids[0]).then((p): Record<string, CardPrices | null> => ({ [ids[0]]: p }))
      : cardPricesMany(ids))
      .catch(() => ({}) as Record<string, CardPrices | null>)
      .then((p) => live && setPrices((all) => ({ ...all, ...Object.fromEntries(ids.map((id) => [id, p[id] ?? null])) })));
    return () => {
      live = false;
    };
  }, [missingKey, props.guest]);
  const trendOf = (it: ScanItem) => {
    const h = hitOf(it);
    const p = h ? prices[h.id] : null;
    return (p && pricesFor(p, it.variant)?.set.trend) ?? null;
  };
  const total = stack.items.reduce((sum, it) => sum + (trendOf(it) ?? 0) * it.quantity, 0);
  const eur = (v: number) => format.number(v, { style: "currency", currency: "EUR" });

  /** Letzte Karte wieder entfernen (falsch erkannt oder doppelt) */
  function undoLast() {
    setStack((s) => ({ ...s, items: s.items.slice(0, -1) }));
    setStatus({ kind: "wait" });
  }

  // --- Laufender Scan -------------------------------------------------------------------
  useEffect(() => {
    if (phase !== "live") return;
    const id = window.setInterval(() => {
      if (stopped.current || away.current || document.hidden || pausedRef.current || priceBusy() || now() < notBefore.current) return;
      const sig = signature();
      const f = grabFrame();
      if (!sig || !f) return;
      // Nur auslösen, wenn wirklich eine Karte im Rahmen liegt (Umriss im Kartenformat), nicht bei Boden oder Händen.
      // Gesucht wird großzügig um den Rahmen herum (Karte in der Hand ist oft größer als der Rahmen).
      const seen = findCardIn(f.v, f.search.x, f.search.y, f.search.w, f.search.h, SEARCH_MIN_HEIGHT).found;
      setCardSeen((old) => (old === seen ? old : seen));
      const prev = detector.current;
      const r = detect(prev, sig);
      if (r.capture && !seen) {
        // Ruhig, aber keine Karte: nicht als gescannt merken, beim nächsten Bild erneut prüfen
        detector.current = { ...r.state, lastScanned: prev.lastScanned, changed: prev.changed, moved: prev.moved, stillCount: prev.stillCount };
        return;
      }
      detector.current = r.state;
      if (r.capture && queue.current.length < MAX_QUEUE && !capturing.current) void capture(sig);
    }, TICK_MS);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- läuft nur, solange der Scan-Modus offen ist
  }, [phase]);

  // Messe-Stationen: Ein QR-Code einer Station im Kamerabild löst sie direkt aus (nur Links dieser App).
  // Die gescannten Karten bleiben gespeichert; von der Station geht es per Knopf zurück zum Preis-Check.
  const [station, setStation] = useState(false);
  useStationQr({
    video,
    active: phase === "live",
    busy: () => capturing.current || queue.current.length > 0,
    onStation: (code) => {
      stopped.current = true;
      setStation(true);
      stopCamera(true);
      // /qr/<code> ist eine Weiterleitung auf dem Server (keine Seite), daher volle Navigation statt router.push
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/${locale}/qr/${code}`);
    },
    onSlab: priceMode ? (slab) => {
      if (sameBack(slab)) return false;
      showSlabForm(slab);
      return true;
    } : undefined,
  });

  async function startLive() {
    dropLookup();
    unlockSound();
    stopped.current = false;
    setStatus({ kind: "wait" });
    setCardSeen(false);
    setPhase("live");
    if (resumeCamera()) {
      notBefore.current = now() + NEXT_PAUSE_MS;
      return;
    }
    held.current = false;
    away.current = false;
    // Kamera war inzwischen ganz aus: Die zuletzt geprüfte Karte trotzdem nicht noch einmal scannen, wenn sie liegen blieb
    const last = priceMode && phase === "review" ? detector.current.lastScanned : null;
    detector.current = last ? { ...initialDetector(), lastScanned: last, changed: false, moved: false } : initialDetector();
    if (!(await startCamera())) setPhase("intro");
  }

  /** Slab von Hand eingeben: Kamera nur anhalten, danach geht es ohne neue Nachfrage weiter */
  function openSlabForm() {
    if (!priceBusy()) showSlabForm(null);
  }

  function slabByHand(slab: Slab) {
    dropLookup();
    showSlab(slab);
  }

  /** Rückseite gelesen, Slab umgedreht: Kamera an, die Vorderseite liefert Karte und Note */
  function scanFront() {
    setBack(qrSlab);
    void startLive();
  }

  function stopLive() {
    stopped.current = true;
    setBack(null);
    stopCamera();
    setPhase(stack.items.length > 0 || queue.current.length > 0 ? "review" : "intro");
  }

  // Direkt beim Öffnen starten.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || phase !== "live") return;
    autoStarted.current = true;
    void startLive();
    return () => {
      autoStarted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur einmal beim Öffnen
  }, []);

  // Preis-Check: Die angehaltene Kamera geht nach zwei Minuten ganz aus, und sofort, wenn kein Scan mehr folgt
  const holding = (phase === "review" || phase === "slab") && priceMode;
  const noNextScan = collect || share !== null || left === 0;
  useEffect(() => {
    if (!holding) return;
    if (noNextScan) {
      stopCamera(true);
      return;
    }
    const id = window.setTimeout(() => stopCamera(true), HOLD_MS);
    return () => window.clearTimeout(id);
  }, [holding, noNextScan, stopCamera]);

  // --- Binder-Seite ---------------------------------------------------------------------
  async function startPagePhoto() {
    unlockSound();
    setPhase("pagePhoto");
    await startCamera();
  }

  /** turn: Foto dabei um 90° nach rechts drehen */
  async function takePhotoFrom(source: CanvasImageSource, w: number, h: number, turn = false) {
    const scale = Math.min(1, 2600 / Math.max(w, h));
    const c = turn ? canvasOf(h * scale, w * scale) : canvasOf(w * scale, h * scale);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    if (turn) {
      g.translate(c.width, 0);
      g.rotate(Math.PI / 2);
      g.drawImage(source, 0, 0, c.height, c.width);
      g.resetTransform();
    } else g.drawImage(source, 0, 0, c.width, c.height);
    const data = g.getImageData(0, 0, c.width, c.height);
    const url = URL.createObjectURL(await toBlob(c, 0.8));
    const r = frameRect(c.width, c.height, 0.9);
    // Rahmen im Seitenformat als Vorschlag für die Ecken
    let fw = r.h * PAGE_RATIO;
    let fh = r.h;
    if (fw > c.width * 0.9) {
      fw = c.width * 0.9;
      fh = fw / PAGE_RATIO;
    }
    const x0 = (c.width - fw) / 2;
    const y0 = (c.height - fh) / 2;
    // Eine Seite mit 3 × 3 Fächern ist hochkant; liegt das Foto quer, erst drehen lassen
    const auto = c.height > c.width ? findPage(data) : null;
    const found = auto !== null && auto.score >= PAGE_SURE;
    setPageFound(found);
    setQuad(found ? auto.quad : [{ x: x0, y: y0 }, { x: x0 + fw, y: y0 }, { x: x0 + fw, y: y0 + fh }, { x: x0, y: y0 + fh }]);
    setPhoto({ url, width: c.width, height: c.height, data });
    stopCamera();
    setPhase("corners");
  }

  /** Foto der Binder-Seite: wo möglich ein echtes Kamerafoto (volle Auflösung), sonst ein Bild aus dem Video */
  async function takePagePhoto() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const track = stream.current?.getVideoTracks()[0];
    const Capture = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => ImageCaptureLike }).ImageCapture;
    if (track && Capture) {
      try {
        const bmp = await createImageBitmap(await new Capture(track).takePhoto(), { imageOrientation: "from-image" });
        try {
          // Nur verwenden, wenn das Foto genauso ausgerichtet ist wie das Kamerabild (hochkant/quer)
          if (bmp.width > v.videoWidth && bmp.width > bmp.height === v.videoWidth > v.videoHeight) {
            await takePhotoFrom(bmp, bmp.width, bmp.height);
            return;
          }
        } finally {
          bmp.close();
        }
      } catch {
        // dann eben das Videobild
      }
    }
    await takePhotoFrom(v, v.videoWidth, v.videoHeight);
  }

  async function pagePhotoFromFile(file: File | undefined) {
    if (!file) return;
    try {
      const img = await decode(file);
      const w = "naturalWidth" in img ? img.naturalWidth : img.width;
      const h = "naturalHeight" in img ? img.naturalHeight : img.height;
      // Von oben fotografiert, speichern Handys das Foto oft quer. Eine Seite mit 3 × 3 Fächern ist immer hochkant.
      await takePhotoFrom(img, w, h, w > h);
    } catch {
      setError("scan_image_invalid");
    }
  }

  /** Knopf „Drehen“: Foto der Binder-Seite um 90° nach rechts */
  async function turnPagePhoto() {
    if (!photo) return;
    const c = canvasOf(photo.width, photo.height);
    c.getContext("2d")!.putImageData(photo.data, 0, 0);
    await takePhotoFrom(c, photo.width, photo.height, true);
    release(c);
  }

  // Foto der Binder-Seite wieder freigeben: beim nächsten Foto, nach dem Scan und beim Verlassen
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  async function scanPage() {
    if (!photo || !quad) return;
    setError(null);
    setPhase("pageScan");
    setStopping(false);
    stopped.current = false;
    const quads = pocketQuads(quad);
    const wideQuads = pocketQuads(quad, -POCKET_SEARCH);
    const status: ("wait" | "reading" | "ok" | "empty" | "none")[] = Array(9).fill("wait");
    let closed = false;
    const cancelled = new Promise<void>((resolve) => (cancelPage.current = resolve));
    const mark = (i: number, s: (typeof status)[number]) => {
      if (closed) return;
      status[i] = s;
      setCells([...status]);
    };
    setCells([...status]);
    const source = { data: photo.data.data, width: photo.width, height: photo.height };
    const cutOut = (q: Quad, w: number) => {
      const h = Math.round(w / CARD_RATIO);
      const c = canvasOf(w, h);
      c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(warpQuad(source, q, w, h)), w, h), 0, 0);
      return c;
    };
    const found: (ScanItem | null)[] = Array(9).fill(null);

    const scanPocket = async (i: number) => {
      const c = cutOut(quads[i], POCKET_W);
      let shot: ReturnType<typeof cardShot> | null = null;
      try {
        // Leeres Fach? Dann nicht scannen (spart Scans)
        if (emptyPocket(c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data, c.width, c.height)) return mark(i, "empty");
        mark(i, "reading");
        // Ecken sitzen selten genau: zusätzlich etwas größer ausschneiden und dort die Karte am Umriss suchen.
        // Der Server nimmt den Ausschnitt, der besser zum Katalog passt.
        const wide = cutOut(wideQuads[i], Math.round((POCKET_W * (1 + 2 * POCKET_SEARCH)) / 0.92));
        shot = cardShot(wide, 0, 0, wide.width, wide.height, { card: Math.round(POCKET_W / CARD_RATIO), edge: DETAIL_MAX_W }, { minHeight: POCKET_MIN_HEIGHT });
        release(wide);

        const fd = new FormData();
        fd.set("photo", await toBlobUnder(c, MAIN_BYTES), "fach.jpg");
        const edge = detailOf(c, 0, c.height);
        fd.set("detail", await toBlobUnder(edge, DETAIL_BYTES), "rand.jpg");
        release(edge);
        appendGray(fd, grayForMatch(c));
        if (shot.found) {
          fd.set("alt", await toBlobUnder(shot.card, MAIN_BYTES), "umriss.jpg");
          fd.set("altdetail", await toBlobUnder(shot.edge, DETAIL_BYTES), "umriss-rand.jpg");
          appendGray(fd, grayForMatch(shot.card), "alt");
        }
        appendLearn(fd);
        const r = await inTime(scanPocketPhoto(locale, fd)).catch((): ScanActionResult => ({ error: "scan_failed", left: null }));
        const rest = r.left;
        if (rest !== null) setLeft((old) => (old === null ? rest : Math.min(old, rest)));
        if ("error" in r && (r.error === "scan_limit_reached" || r.error === "scan_busy" || r.error === "scan_credit_empty" || r.error === "scan_unavailable" || r.error === "not_authenticated")) {
          setError(r.error);
          stopped.current = true;
          return mark(i, "wait");
        }
        // Nicht lesbar: Das Fach bleibt als „Nicht erkannt“ in der Liste, damit keine Karte unbemerkt fehlt
        const match = "error" in r ? null : r.match;
        const hit = match?.hits[0];
        const thumb = canvasOf(90, 90 / CARD_RATIO);
        thumb.getContext("2d")!.drawImage(!("error" in r) && r.alt ? shot.card : c, 0, 0, thumb.width, thumb.height);
        found[i] = {
          key: newKey(),
          thumb: thumb.toDataURL("image/jpeg", 0.6),
          reading: match?.reading ?? null,
          hits: match?.hits ?? [],
          picked: hit ? 0 : -1,
          sure: match?.sure ?? false,
          language: defaultLanguage(match?.reading.language ?? null),
          variant: null,
          condition: null,
          quantity: 1,
          pocket: stack.binder ? (page - 1) * 9 + i : null,
          learn: "error" in r ? undefined : r.learn,
        };
        release(thumb);
        mark(i, hit ? "ok" : "none");
        if (hit) signal("ok");
      } finally {
        release(c, shot?.card, shot?.edge);
      }
    };

    // Bis zu PARALLEL Fächer gleichzeitig; nach „Abbrechen“ oder leerem Guthaben beginnt kein neues Fach
    let next = 0;
    const all = Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        while (next < 9 && !stopped.current) {
          const i = next++;
          await scanPocket(i).catch((e) => {
            // Zuschneiden oder Foto gescheitert: als nicht gescannt melden, damit keine Karte unbemerkt fehlt
            console.error("Binder-Seite: Fach", e);
            if (!closed) setError("scan_failed");
            mark(i, "wait");
          });
        }
      }),
    );
    await Promise.race([all, cancelled.then(() => sleep(STOP_GRACE_MS))]);
    closed = true;
    setPageRest(status.filter((x) => x === "wait" || x === "reading").length);
    const items = found.filter((x): x is ScanItem => x !== null);
    setStack((s) => ({ ...s, items: [...s.items.filter((it) => it.pocket === null || Math.floor(it.pocket / 9) !== page - 1), ...items] }));
    setPhoto(null);
    setPhase("review");
  }

  // --- Ansicht --------------------------------------------------------------------------
  const errorText = error === "camera" ? t("cameraError") : error ? tErr(error) : null;

  if (phase === "slab") return <SlabForm initial={qrSlab} looking={looking} onFront={qrSlab && left !== 0 ? scanFront : undefined} onBack={() => void startLive()} onDone={slabByHand} />;

  if (phase === "review" && priceMode && !collect) {
    return <>
      <SeenSignal seen={seen} onDone={() => setSeen(null)} />
      {share && <div className="mx-auto max-w-[470px] space-y-4">
    <button type="button" className="btn-ghost min-h-11" onClick={()=>setShare(null)}>← {tFeed("cardPostBack")}</button>
    <h1 className="text-2xl font-bold">{tFeed("cardPostShow")}</h1>
    <PostComposer userId={props.userId} privateProfile={props.privateProfile} sourceFile={share.file} initialCaption={share.caption}/>
  </div>}
      <div hidden={Boolean(share)} className="space-y-4">{props.guest && left !== null && <div className="mx-auto max-w-lg"><GuestCounter left={left} messe={props.messe} /></div>}
      {!props.guest && props.credit && left !== null && <p className="mx-auto max-w-lg rounded-xl border border-line bg-night-2 p-3 text-sm" data-testid="member-scan-left">{t("creditLeft", { count: left })} · {t("creditNoCharge")}</p>}<ScanPriceCheck
        key={stack.items.at(-1)?.key ?? "leer"}
        stack={stack}
        prices={prices}
        guest={props.guest}
        messe={props.messe}
        onChange={setStack}
        onNext={() => {
          setError(null);
          sharePhoto.current=null;
          setStack((s) => ({ ...s, items: [] }));
          // Gratis-Scans verbraucht: jetzt das Konto anbieten
          if (left === 0) setPhase("intro");
          else void startLive();
        }}
        onCollect={() => {
          // Ohne Konto keine Sammlung: erst Konto anlegen
          if (props.guest) window.location.assign(guestAccountHref(locale, "neu"));
          else setCollect(true);
        }}
        onShare={props.guest ? undefined : ()=>{
          const it=stack.items.at(-1);
          const hit=it?.hits[it.picked];
          if(!it||!hit) return;
          setShare({file:sharePhoto.current?.key===it.key?sharePhoto.current.file:undefined,caption:nameOf(hit)});
        }}
      /></div>
    </>;
  }

  if (phase === "review") {
    return (
      <ScanReview
        stack={stack}
        binders={props.binders}
        notice={[errorText, props.mode === "page" && pageRest > 0 && t("pageRest", { count: pageRest })].filter(Boolean).join(" ") || null}
        onChange={setStack}
        onMore={() => {
          setError(null);
          setPageRest(0);
          setCollect(false);
          if (props.mode === "page") {
            // Gleich die nächste Seite fotografieren; ohne Guthaben zur Startseite mit der Erklärung
            setPage((p) => p + 1);
            if (left === 0) setPhase("intro");
            else void startPagePhoto();
          } else {
            // Weitere Karten: Kamera gleich wieder an
            void startLive();
          }
        }}
        onSaved={() => saveStack(null, props.mode)}
        showSpeed={!props.credit}
      />
    );
  }

  if (phase === "intro" && props.guest) {
    if (props.messe) {
      const closed = left === 0 || error === "messe_scan_guest_empty" || error === "messe_scan_closed" || error === "messe_scan_full" || error === "scan_unavailable";
      return <section className="mx-auto max-w-lg space-y-4" aria-labelledby="messe-scan-title">
        <h1 id="messe-scan-title" className="text-3xl font-bold">{tGuest("messeTitle")}</h1>
        <div className="card space-y-3">
          <p className="text-lg font-extrabold">{tGuest("messeOffer")}</p>
          {left !== null && <p className="font-bold" data-testid="messe-left">{tGuest("messeLeft", { count: left })}</p>}
          <p className="text-sm">{tGuest("intro")}</p>
          {errorText && <p role="alert" className="error">{errorText}</p>}
        </div>
        {closed ? <Link href="/scannen/einstieg" className="btn btn-primary w-full">{tGuest("messeNormal")}</Link> : <button type="button" onClick={startLive} className="btn btn-primary min-h-11 w-full">{(error === "messe_scan_busy" || error === "messe_scan_wait") ? tGuest("messeRetry") : tGuest("start")}</button>}
        <a href="https://www.cardmarket.com/" target="_blank" rel="noopener noreferrer" className="btn btn-ghost w-full">{tGuest("messeManual")}</a>
        <p className="text-center text-xs text-cream/70">{tGuest("messeHint")}</p>
      </section>;
    }
    if (left === 0 || error === "guest_scan_empty" || error === "guest_scan_busy") return <GuestWall busy={error === "guest_scan_busy"} />;
    return (
      <section className="mx-auto max-w-lg space-y-4" aria-labelledby="guest-scan-title">
        <h1 id="guest-scan-title" className="text-3xl font-bold">{tGuest("title")}</h1>
        <div className="card space-y-3">
          <p className="text-lg font-extrabold" data-testid="guest-left">{tGuest("left", { count: left ?? 0 })}</p>
          <p className="text-sm">{tGuest("intro")}</p>
          <p className="text-xs text-cream/75">{tGuest("noCharge")}</p>
          {errorText && <p role="alert" className="error">{errorText}</p>}
        </div>
        <button type="button" onClick={startLive} className="btn btn-primary min-h-11 w-full">{tGuest("start")}</button>
        <p className="text-center text-sm text-cream/70">{tGuest("startHint")}</p>
        <div className="space-y-2 border-t-2 border-line pt-4">
          <p className="text-sm">{tGuest("orAccount")}</p>
          <p className="text-xs text-cream/75">{tGuest("accountAge")}</p>
          <a href={guestAccountHref(locale, "neu")} className="btn btn-ghost min-h-11 w-full justify-center text-center">{tGuest("create")}</a>
          <a href={guestAccountHref(locale, "login")} className="link flex min-h-11 items-center justify-center text-sm">{tGuest("login")}</a>
        </div>
      </section>
    );
  }

  if (phase === "intro") {
    const pages = Math.max(10, page + 2);
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <h1 className="text-2xl font-bold">{props.mode === "page" ? t("pageTitle") : priceMode ? t("priceTitle") : t("title")}</h1>
        <div className="card space-y-3">
          <p>{props.mode === "page" ? t("pageIntro") : priceMode ? t("priceIntro") : t("intro")}</p>
          {props.mode === "cards" && <p className="text-sm text-cream/70">{t("introChute")}</p>}
          {!priceMode && (
          <div>
            <label htmlFor="scan-binder-start" className="label">{t("binder")}</label>
            <select
              id="scan-binder-start"
              value={stack.binder ?? ""}
              onChange={(e) => {
                const b = e.target.value || null;
                setStack((s) => ({ ...s, binder: b }));
                setPage(firstFreePage(props.occupied?.[b ?? ""] ?? []));
              }}
              className="input"
            >
              <option value="">{t("noBinder")}</option>
              {props.binders.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          )}
          {props.mode === "page" && stack.binder && (
            <div>
              <label htmlFor="scan-page" className="label">{t("whichPage")}</label>
              <select id="scan-page" value={page} onChange={(e) => setPage(Number(e.target.value))} className="input">
                {Array.from({ length: pages }, (_, i) => i + 1).map((p) => {
                  const used = (props.occupied?.[stack.binder!] ?? []).filter((x) => Math.floor(x / 9) === p - 1).length;
                  return <option key={p} value={p}>{props.occupied ? t("pageOption", { page: p, used }) : t("pageOptionPlain", { page: p })}</option>;
                })}
              </select>
              {!props.occupied && <p role="alert" className="mt-1 text-sm font-bold">{t("occupiedUnknown")}</p>}
            </div>
          )}
          {left !== null && <p className="text-sm text-cream/70">{props.credit ? t("creditLeft", { count: left }) : t("left", { count: left })}</p>}
          {props.mode === "page" && left !== null && left > 0 && left < 9 && <p className="text-sm font-bold" role="note">{t("pageCredit", { count: left })}</p>}
          {props.credit && <>
            <p className="font-bold text-sm">{t("creditNoCharge")}</p>
            <details className="text-sm text-cream/80"><summary className="cursor-pointer font-semibold min-h-11 flex items-center">{t("creditDetails")}</summary><p>{t("creditHow")}</p><p className="mt-2">{t("creditManual")}</p></details>
          </>}
          {errorText && <p role="alert" className="error">{errorText}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" onClick={props.mode === "page" ? startPagePhoto : startLive} disabled={left === 0} className="btn btn-primary w-full">
            {props.mode === "page" ? t("startPage") : t("start")}
          </button>
          {stack.items.length > 0 && (
            <button type="button" onClick={() => setPhase("review")} className="btn btn-ghost w-full">
              {t("toReview", { count: stack.items.length })}
            </button>
          )}
          {(!priceMode || (props.credit && left === 0)) && <Link href={props.handHref} className="link min-h-11 self-center text-sm">{t("byHand")}</Link>}
        </div>
      </div>
    );
  }

  if (phase === "corners" && photo && quad) {
    return <CornerEditor found={pageFound} photo={photo} quad={quad} onChange={setQuad} onBack={() => { setPhoto(null); void startPagePhoto(); }} onTurn={turnPagePhoto} onDone={scanPage} />;
  }

  if (phase === "pageScan") {
    return (
      <div className="mx-auto max-w-sm space-y-4">
        <h1 className="text-2xl font-bold">{t("pageScanning")}</h1>
        <ol className="grid grid-cols-3 gap-2" aria-live="polite">
          {cells.map((c, i) => (
            <li
              key={i}
              className={`flex aspect-[63/88] items-center justify-center rounded-lg border-[3px] text-center text-xs font-bold ${
                c === "ok" ? "border-ok bg-ok/40" : c === "reading" ? "animate-pulse border-brand bg-brand/15" : c === "none" ? "border-sun bg-sun/15" : c === "empty" ? "border-dashed border-line text-cream/50" : "border-line"
              }`}
            >
              {i + 1}
              <br />
              {t(`cell.${c}`)}
            </li>
          ))}
        </ol>
        {errorText && <p role="alert" className="error">{errorText}</p>}
        <button type="button" disabled={stopping} onClick={() => { stopped.current = true; setStopping(true); cancelPage.current(); }} className="btn btn-ghost w-full">{t("stop")}</button>
      </div>
    );
  }

  // Kamera (laufender Scan oder Foto der Binder-Seite)
  const pageMode = phase === "pagePhoto";
  const latest = !pageMode ? stack.items.at(-1) : undefined;
  const count = stack.items.reduce((n, it) => n + it.quantity, 0);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={pageMode ? t("pageTitle") : priceMode ? t("priceTitle") : t("title")}>
      <video ref={attachVideo} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      <SeenSignal seen={seen} onDone={() => setSeen(null)} />
      {station && (
        <p role="status" className="absolute inset-x-4 top-1/3 z-10 rounded-2xl bg-black/80 p-4 text-center font-display text-xl font-bold">
          <InlineIcon name="pin" /> {t("stationFound")}
        </p>
      )}
      {/* Rahmen */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className={`relative overflow-hidden rounded-2xl border-4 shadow-[0_0_0_2000px_rgba(0,0,0,0.35)] ${status.kind === "ok" || cardSeen ? "border-ok" : "border-brand"}`}
          style={pageMode ? { height: "70%", aspectRatio: `${3 * 63} / ${3 * 88}`, maxWidth: "92%" } : { height: "62%", aspectRatio: "63 / 88", maxWidth: "80%" }}
        >
          {/* Kurzes Aufblitzen beim Foto (wie ein Auslöser) */}
          {flash > 0 && <div key={flash} className="scan-flash" data-testid="scan-flash" aria-hidden />}
          {/* Roter Scan-Balken: zeigt, dass der Scanner gerade arbeitet */}
          {!pageMode && (
            <div className="scan-line" data-testid="scan-line" aria-hidden>
              <span />
            </div>
          )}
        </div>
      </div>

      <div className="relative flex items-center justify-between p-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <button type="button" onClick={pageMode ? () => { stopCamera(); setPhase("intro"); } : stopLive} className="flex size-11 items-center justify-center rounded-xl bg-black/60" aria-label={t("close")}>✕</button>
        {latest ? (
          <LatestCard item={latest} hit={hitOf(latest)} name={(h) => nameOf(h)} price={trendOf(latest)} eur={eur} variantLabel={latest.variant ? tVariant(latest.variant) : null} onUndo={undoLast} big={priceMode} />
        ) : (
          <span className="rounded-xl bg-black/60 px-3 py-2 font-display text-lg font-bold uppercase">{pageMode ? (stack.binder ? t("pageLabel", { page }) : t("pageTitle")) : priceMode ? t("priceTitle") : t("liveTitle")}</span>
        )}
        {torch !== null ? (
          <button type="button" onClick={toggleTorch} aria-pressed={torch} className={`flex size-11 items-center justify-center rounded-xl ${torch ? "bg-sun text-ink" : "bg-black/60"}`} aria-label={t("torch")}>
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" /></svg>
          </button>
        ) : (
          <span className="size-11" />
        )}
      </div>

      <div className="relative mt-auto space-y-3 rounded-t-3xl border-t-[3px] border-ink bg-night-2 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] text-cream">
        {(props.guest || props.credit) && left !== null && <p className="text-center text-xs font-bold" data-testid="live-scan-left">{props.guest ? tGuest(props.messe ? "messeLeft" : "left", { count: left }) : t("creditLeft", { count: left })}</p>}
        {pageMode ? (
          <>
            <p className="text-center font-semibold">{t("pageHint")}</p>
            {errorText && <p role="alert" className="error">{errorText}</p>}
            <div className="flex gap-2">
              <label className="btn btn-ghost cursor-pointer">
                {t("fromGallery")}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pagePhotoFromFile(e.target.files?.[0])} />
              </label>
              <button type="button" onClick={() => void takePagePhoto()} className="btn btn-primary flex-1">{t("takePhoto")}</button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate font-semibold" aria-live="polite">
                {paused ? t("paused") : status.kind === "shot" ? t("shot") : status.kind === "ok" ? t("recognized", { name: status.text ?? "" }) : status.kind === "reading" || busy > 0 ? (status.text ?? t("reading")) : status.kind === "none" ? t("notRecognized") : cardSeen ? t("cardSeen") : t("holdCard")}
              </p>
              {!priceMode && <p className="shrink-0 text-sm" data-testid="scan-total">
                <span className="font-bold">{t("counter", { count })}</span>
                {total > 0 && (
                  <>
                    {" · "}
                    <span>{eur(total)}</span>
                  </>
                )}
              </p>}
            </div>
            <div className="flex items-center gap-1.5">
              {/* Preis-Check: Variante wird beim Preis gewählt */}
              <div role="group" aria-label={t("variantNext")} className={`flex min-w-0 flex-1 gap-1.5 overflow-x-auto ${priceMode ? "invisible" : ""}`}>
                {QUICK_VARIANTS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={nextVariant === v}
                    onClick={() => setNextVariant(nextVariant === v ? null : v)}
                    className={`min-h-9 shrink-0 rounded-full border-2 px-3 text-sm font-semibold ${nextVariant === v ? "border-ink bg-brand text-ink" : "border-line text-cream/80"}`}
                  >
                    {tVariant(v)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-pressed={sound}
                aria-label={t("sound")}
                onClick={() => {
                  setSoundOn(!sound);
                  setSound(!sound);
                  // Gleich vorspielen, damit man hört, wie „erkannt“ klingt
                  if (!sound) signal("ok");
                }}
                className={`grid min-h-9 w-11 shrink-0 place-items-center rounded-full border-2 ${sound ? "border-ink bg-brand text-ink" : "border-line text-cream/80"}`}
              >
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 9v6h4l5 4V5L8 9z" />
                  {sound ? <path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" /> : <path d="M17 9.5l5 5M22 9.5l-5 5" />}
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setPaused(!paused)}
                aria-pressed={paused}
                className={`flex min-h-9 shrink-0 items-center gap-1 rounded-full border-2 px-3 text-sm font-semibold ${paused ? "border-ink bg-sun text-ink" : "border-line text-cream/80"}`}
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
                  {paused ? <path d="M8 5v14l11-7z" /> : <path d="M7 5h4v14H7zM13 5h4v14h-4z" />}
                </svg>
                {paused ? t("resume") : t("pause")}
              </button>
            </div>
            {errorText && <p role="alert" className="error">{errorText}</p>}
            {/* Einmal fragen: Darf der Scanner aus den Fotos lernen? (freiwillig, jederzeit in den Einstellungen änderbar) */}
            {learning === null && !priceMode && (
              <div className="space-y-2 rounded-xl border-2 border-line p-3 text-sm" data-testid="scan-learning-ask">
                <p className="font-semibold">{t("learnAskTitle")}</p>
                <p className="text-cream/80">
                  {t.rich("learnAskText", { privacy: (c) => <Link href="/datenschutz" target="_blank" className="link">{c}</Link> })}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => answerLearning(true)} className="btn btn-primary flex-1 py-2">{t("learnYes")}</button>
                  <button type="button" onClick={() => answerLearning(false)} className="btn btn-ghost flex-1 py-2">{t("learnNo")}</button>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              {/* Kamera-App des Handys: schärfere Fotos, die kleine Nummer unten ist lesbar */}
              <label className="btn btn-ghost cursor-pointer">
                {t("cameraApp")}
                <input type="file" accept="image/*" capture="environment" aria-describedby="scan-photo-quality" className="sr-only" onChange={(e) => { void fromCameraApp(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {/* Auslöser wie bei der Kamera: fotografiert sofort, auch wenn der Rahmen nicht grün ist */}
              <button
                type="button"
                onClick={shootNow}
                aria-label={t("shutter")}
                data-testid="scan-shutter"
                className="flex size-12 shrink-0 items-center justify-center rounded-full border-[3px] border-cream bg-transparent"
              >
                <span className="size-9 rounded-full bg-cream" aria-hidden />
              </button>
              {priceMode ? (
                <button type="button" onClick={openSlabForm} disabled={busy > 0} className="btn btn-ghost flex-1 px-2">{tSlab("byHand")}</button>
              ) : (
                <button type="button" onClick={stopLive} className="btn btn-primary flex-1">{t("done", { count })}</button>
              )}
            </div>
            {priceMode && (waitFront
              ? <p role="status" className="font-bold" data-testid="slab-front">{tSlab("frontHint", { slab: waitFront.company, cert: waitFront.cert ?? "" })}</p>
              : <p className="text-sm text-cream/70">{t("priceOneCard")} {!props.messe && tSlab("holdHint")}</p>)}
            <p id="scan-photo-quality" className="text-xs text-cream/70">{t("cameraPhotoHint")}</p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Ergebniskarte oben im Scan-Modus (wie bei TCGplayer, Collectr oder Foilcase): Bild, Name, Set und Nummer,
 * Preis laut Cardmarket und ein Knopf zum Rückgängigmachen – ohne den Scan zu unterbrechen.
 */
function LatestCard({
  item,
  hit,
  name,
  price,
  eur,
  variantLabel,
  onUndo,
  big = false,
}: {
  item: ScanItem;
  hit: ScanHit | null;
  name: (h: ScanHit) => string;
  price: number | null;
  eur: (v: number) => string;
  variantLabel: string | null;
  onUndo: () => void;
  /** Preis-Check: Preis groß anzeigen */
  big?: boolean;
}) {
  const t = useTranslations("ScanMode");
  const img = hit?.image ?? item.thumb;
  return (
    <section
      aria-label={t("lastCards")}
      className={`mx-2 flex min-w-0 flex-1 items-center gap-2 rounded-xl border-2 bg-night-2/90 p-1.5 text-cream ${!hit ? "border-danger" : item.sure ? "border-ok" : "border-sun"}`}
    >
      <div className="h-12 w-[34px] shrink-0 overflow-hidden rounded bg-black/40">
        {img && <img src={img} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-bold">{hit ? name(hit) : t("unknown")}</p>
        {hit && <p className="truncate text-xs text-cream/70">{`${hit.set} · ${hit.number}`}</p>}
        <p className={`truncate ${big ? "text-sm" : "text-xs"}`}>
          {price !== null && <span className={`font-bold text-ok ${big ? "text-lg" : ""}`} data-testid="scan-latest-price">{eur(price)}</span>}
          {price !== null && (variantLabel || (hit && !item.sure)) && " · "}
          {variantLabel && <span>{variantLabel}</span>}
          {variantLabel && hit && !item.sure && " · "}
          {hit && !item.sure && <span className="font-semibold text-sun">{t("check")}</span>}
        </p>
      </div>
      <button type="button" onClick={onUndo} aria-label={t("undo")} className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-black/40">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </svg>
      </button>
    </section>
  );
}

/** Erste Seite eines Binders, auf der alle 9 Fächer frei sind (ab 1 gezählt) */
function firstFreePage(occupied: number[]) {
  const used = new Set(occupied.map((p) => Math.floor(p / 9)));
  let p = 0;
  while (used.has(p)) p++;
  return p + 1;
}

/** Ecken der Binder-Seite auf dem Foto zurechtziehen */
function CornerEditor({
  found,
  photo,
  quad,
  onChange,
  onBack,
  onTurn,
  onDone,
}: {
  /** Karten selbst gefunden: nur noch bestätigen */
  found: boolean;
  photo: { url: string; width: number; height: number };
  quad: Quad;
  onChange: (q: Quad) => void;
  onBack: () => void;
  onTurn: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("ScanMode");
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);

  function move(e: React.PointerEvent) {
    if (drag.current === null || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const x = Math.min(photo.width, Math.max(0, ((e.clientX - r.left) / r.width) * photo.width));
    const y = Math.min(photo.height, Math.max(0, ((e.clientY - r.top) / r.height) * photo.height));
    const next = [...quad] as Quad;
    next[drag.current] = { x, y };
    onChange(next);
  }

  const pct = (p: Point) => ({ left: `${(p.x / photo.width) * 100}%`, top: `${(p.y / photo.height) * 100}%` });
  const cells = pocketQuads(quad, 0);
  const pts = (q: Quad) => q.map((p) => `${p.x},${p.y}`).join(" ");

  // Selbst gefunden: Der Knopf zum Weitermachen steht über dem Foto, damit er ohne Scrollen zu sehen ist
  const turn = (
    <div className="flex items-center gap-3">
      <button type="button" onClick={onTurn} className="btn btn-ghost shrink-0">{t("turnPhoto")}</button>
      <p className="text-sm text-cream/80">{t("turnHint")}</p>
    </div>
  );
  const actions = (
    <div className="flex gap-2">
      <button type="button" onClick={onBack} className="btn btn-ghost">{t("retake")}</button>
      <button type="button" onClick={onDone} className="btn btn-primary flex-1">{t("scanPage")}</button>
    </div>
  );
  return (
    <div className="mx-auto max-w-lg space-y-3">
      <h1 className="text-2xl font-bold">{t(found ? "cornersFoundTitle" : "cornersTitle")}</h1>
      <p className="text-sm text-cream/80">{t(found ? "cornersFoundHint" : "cornersHint")}</p>
      {found ? actions : turn}
      <div ref={box} className="relative touch-none select-none overflow-hidden rounded-xl border-[3px] border-ink" onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
        <img src={photo.url} alt={t("yourPhoto")} className="block w-full" draggable={false} />
        <svg viewBox={`0 0 ${photo.width} ${photo.height}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
          {cells.map((c, i) => (
            <polygon key={i} points={pts(c)} fill="none" stroke="#5ce5e9" strokeWidth={photo.width / 300} strokeDasharray={`${photo.width / 80}`} />
          ))}
          <polygon points={pts(quad)} fill="none" stroke="#5ce5e9" strokeWidth={photo.width / 150} />
        </svg>
        {quad.map((p, i) => (
          <button
            key={i}
            type="button"
            aria-label={t("corner", { n: i + 1 })}
            onPointerDown={(e) => {
              drag.current = i;
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            className="absolute size-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ink bg-brand/80"
            style={pct(p)}
          />
        ))}
      </div>
      {found ? turn : actions}
    </div>
  );
}
