"use client";
/* eslint-disable @next/next/no-img-element -- Kamerabild und Kartenbilder aus der Kartendatenbank */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { findCards } from "@/lib/actions/cards";
import { recognizePhoto, saveScanFeedback, type RecognizeCandidate } from "@/lib/actions/recognize";
import { pokemonCardRef } from "@/lib/card-catalog";
import type { CardHit } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/client";
import { frameRect, sharpness } from "@/lib/scan-detect";
import { appendGray, cardFromFile, cardShot, findCardIn, grayForMatch } from "./gray";

/**
 * Testseite für die eigene Kartenerkennung (Bildvergleich + Feinvergleich).
 * Karte in den Rahmen legen (Rahmen wird grün, sobald ihr Umriss zu sehen ist) und „Foto“ tippen.
 * Das Ergebnis erscheint im Kamerabild und in der Liste; dort tippt man an, welche Karte richtig war.
 * Die Kamera bleibt die ganze Zeit an (einmal erlauben genügt, solange die Seite offen ist).
 */

/** So oft wird geprüft, ob eine Karte im Rahmen liegt (grüner Rahmen) */
const SEEN_MS = 200;
const SHOTS = 3;
const SHOT_GAP_MS = 70;
const PARALLEL = 3;
/** Längste Seite des Kartenfotos: wie im Scan-Modus klein genug für schnelles Hochladen (die Nummer kommt aus dem Rand) */
const MAIN_MAX = 1000;
const TALLY_KEY = "tracacon-scan-test";
/** Darunter passt das Foto zu keiner Katalogkarte: nichts anzeigen (Feinvergleich 0–1) */
const MIN_FINE = 0.3;

/** Kurzer Ton und Vibration als Rückmeldung „Karte erkannt“ */
function feedback(audio: { current: AudioContext | null }) {
  if ("vibrate" in navigator) navigator.vibrate(60);
  try {
    audio.current ??= new AudioContext();
    const a = audio.current;
    void a.resume();
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(a.destination);
    osc.start();
    osc.stop(a.currentTime + 0.09);
  } catch {
    // kein Ton möglich
  }
}

type Game = "" | "pokemon" | "onepiece";
type Tally = { total: number; first: number; shown: number };
type Row = {
  key: string;
  photo: string;
  state: "reading" | "done" | "failed";
  candidates: RecognizeCandidate[];
  sure: boolean;
  ms: number;
  /** Dauer der Schritte auf dem Server (ms) */
  steps?: { image: number; reading: number | null; pictures: number };
  /** Zeit vom Tippen auf „Foto“ bis zum Ergebnis (ms), samt Hochladen */
  total?: number;
  /** Antwort: Kennung der richtigen Karte, null = nicht dabei, undefined = noch offen */
  answer?: string | null;
  open: boolean;
  /** Fehlermeldung (mit Schritt, in dem es hakte) */
  detail?: string;
  /** Passt zu keiner Katalogkarte */
  weak?: boolean;
  /** Gespeicherte Testfotos (Pfade im Speicher „scan-tests“) */
  photoPath?: string;
  detailPath?: string;
  /** „Nicht dabei“ gewählt: richtige Karte suchen */
  searching?: boolean;
  /** Woher das Ergebnis kommt: Bildvergleich, KI-Lesung oder beides übereinstimmend */
  via?: "image" | "reading" | "both";
};
type ImageCaptureLike = { takePhoto(): Promise<Blob> };

type Job = { key: string; thumb: string; blob: Blob; detail: Blob | null; gray: ReturnType<typeof grayForMatch>; started: number; whole?: Blob | null };

/** Aktuelle Zeit in ms (für die Dauer-Anzeige; nur in Ereignissen aufgerufen) */
const now = () => Date.now();
/** Millisekunden als Sekunden mit einer Nachkommastelle, z. B. „2,4 s“ */
const secs = (ms: number) => `${(ms / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
/** Zufällige Kennung aus 12 Zeichen (a–z, 0–9) für Testfotos */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
const TEST_BUCKET = "scan-tests";
/** Längste Seite des ganzen Fotos aus der Kamera-App, das zur Auswertung mitgespeichert wird */
const WHOLE_MAX = 1600;

function crop(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, scale: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

function loadTally(): Tally {
  try {
    const t = JSON.parse(localStorage.getItem(TALLY_KEY) ?? "null") as Tally | null;
    if (t && Number.isFinite(t.total)) return t;
  } catch {
    // kein Speicher im Browser
  }
  return { total: 0, first: 0, shown: 0 };
}

export function ScanTest({ userId }: { userId: string }) {
  const t = useTranslations("ScanTest");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const capturing = useRef(false);
  const running = useRef(0);
  const waiting = useRef<Job[]>([]);
  const [shooting, setShooting] = useState(false);
  const gameRef = useRef<Game>("pokemon");
  const [game, setGame] = useState<Game>("pokemon");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  // Nur im Browser geladen (scan-test-loader.tsx): Der Zähler kann direkt aus dem Browser-Speicher kommen
  const [tally, setTally] = useState<Tally>(loadTally);
  /** Größe des Kamerabilds: Der Rahmen wird daraus genau so berechnet wie der ausgewertete Ausschnitt */
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(0);
  /** Taschenlampe: null = nicht verfügbar */
  const [torch, setTorch] = useState<boolean | null>(null);
  /** Zu wenig Licht im Rahmen */
  const [dark, setDark] = useState(false);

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
  /** Liegt gerade eine Karte im Rahmen? (Rahmen wird grün) */
  const [cardSeen, setCardSeen] = useState(false);
  const audio = useRef<AudioContext | null>(null);

  const updateRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = (row: Row) => setRows((rs) => [row, ...rs].slice(0, 60));

  // --- Kamera: einmal starten, bleibt an, bis die Seite verlassen wird ----------------------
  const startCamera = useCallback(async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        audio: false,
      });
      stream.current = s;
      const track = s.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as { focusMode?: string[]; torch?: boolean };
      if (caps.focusMode?.includes("continuous")) {
        await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
      }
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
      }
      return { ok: true, torch: caps.torch === true };
    } catch {
      return { ok: false, torch: false };
    }
  }, []);

  useEffect(() => {
    void startCamera().then(({ ok, torch: hasTorch }) => {
      if (!ok) setError(t("cameraError"));
      setTorch(hasTorch ? false : null);
    });
    return () => {
      stream.current?.getTracks().forEach((tr) => tr.stop());
      stream.current = null;
    };
  }, [startCamera, t]);

  // --- Bild aus dem Kartenrahmen ---------------------------------------------------------
  function frame(margin = 0.06) {
    const v = video.current;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    const r = frameRect(v.videoWidth, v.videoHeight);
    const mx = r.w * margin;
    const my = r.h * margin;
    const x = Math.max(0, r.x - mx);
    const y = Math.max(0, r.y - my);
    return { v, r, x, y, w: Math.min(v.videoWidth - x, r.w + 2 * mx), h: Math.min(v.videoHeight - y, r.h + 2 * my) };
  }

  /**
   * Foto mit der Kamera-App des Handys (volle Qualität, Autofokus): Karte darin suchen und ausschneiden.
   * Danach läuft die Vorschau weiter (falls das Handy sie beim Öffnen der Kamera-App beendet hat, startet sie neu).
   */
  async function fromCameraApp(file: File | undefined) {
    if (!file || capturing.current) return;
    const started = now();
    capturing.current = true;
    setShooting(true);
    try {
      // Ganzes Foto verkleinert mitspeichern: zeigt bei der Auswertung, ob die Karte richtig ausgeschnitten wurde
      const shot = await cardFromFile(file, MAIN_MAX, 1600, { whole: WHOLE_MAX });
      if (!shot) {
        setError(t("error.scan_image_invalid"));
        return;
      }
      const whole = shot.whole ? await new Promise<Blob | null>((res) => shot.whole!.toBlob(res, "image/jpeg", 0.85)) : null;
      await queueShot(shot.card, shot.edge, started, whole);
    } finally {
      capturing.current = false;
      setShooting(false);
      if (stream.current?.getVideoTracks()[0]?.readyState === "ended") void startCamera();
    }
  }

  async function queueShot(card: HTMLCanvasElement, edge: HTMLCanvasElement, started: number, whole: Blob | null = null) {
    const [blob, detail] = await Promise.all([
      new Promise<Blob | null>((res) => card.toBlob(res, "image/jpeg", 0.9)),
      new Promise<Blob | null>((res) => edge.toBlob(res, "image/jpeg", 0.9)),
    ]);
    if (!blob) return;
    const key = newKey();
    const thumb = crop(card, 0, 0, card.width, card.height, 120 / card.width).toDataURL("image/jpeg", 0.7);
    waiting.current.push({ key, thumb, blob, detail, gray: grayForMatch(card), started, whole });
    work();
  }

  /** Foto: das schärfste von drei kurz nacheinander aufgenommenen Bildern des Kartenrahmens */
  async function capture() {
    if (capturing.current) return;
    const started = now();
    capturing.current = true;
    setShooting(true);
    try {
      // Drei Aufnahmen kurz nacheinander: Karte am Umriss ausgeschnitten, dazu ihr unterer Rand in voller Auflösung.
      // Die mit dem schärfsten Rand (Kürzel und Nummer) gewinnt.
      // Zuerst ein echtes Foto der Kamera (wo der Browser es kann): bei wenig Licht deutlich schärfer als das Videobild
      let best: { card: HTMLCanvasElement; edge: HTMLCanvasElement; score: number } | null = null;
      const f0 = frame();
      const still = f0 ? await stillShot(f0) : null;
      if (still) best = { ...still, score: Infinity };
      for (let i = 0; i < SHOTS && !still; i++) {
        if (i > 0) await sleep(SHOT_GAP_MS);
        const f = frame();
        if (!f) continue;
        const shot = cardShot(f.v, f.x, f.y, f.w, f.h, { card: MAIN_MAX, edge: 1600 });
        const g = grayForMatch(shot.edge);
        const score = sharpness(g.data as unknown as Uint8ClampedArray, g.width, g.height);
        if (!best || score > best.score) best = { card: shot.card, edge: shot.edge, score };
      }
      if (!best) return;
      await queueShot(best.card, best.edge, started);
    } finally {
      capturing.current = false;
      setShooting(false);
    }
  }

  /**
   * Echtes Kamerafoto (ImageCapture, z. B. Chrome auf Android; iPhone kann das im Browser nicht).
   * Das Foto hat dieselbe Bildmitte wie das Videobild; der Rahmen wird über die lange Seite umgerechnet.
   * Nur verwenden, wenn darin ein Kartenumriss gefunden wird – sonst null (dann zählen die Videobilder).
   */
  async function stillShot(f: NonNullable<ReturnType<typeof frame>>) {
    const track = stream.current?.getVideoTracks()[0];
    const Capture = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => ImageCaptureLike }).ImageCapture;
    if (!track || !Capture) return null;
    try {
      const bmp = await createImageBitmap(await new Capture(track).takePhoto(), { imageOrientation: "from-image" });
      try {
        const v = f.v;
        const longPhoto = Math.max(bmp.width, bmp.height);
        const longVideo = Math.max(v.videoWidth, v.videoHeight);
        if (bmp.width > bmp.height !== v.videoWidth > v.videoHeight || longPhoto <= longVideo) return null;
        const s = longPhoto / longVideo;
        const ox = bmp.width / 2 - (v.videoWidth * s) / 2;
        const oy = bmp.height / 2 - (v.videoHeight * s) / 2;
        const x = Math.max(0, ox + f.x * s);
        const y = Math.max(0, oy + f.y * s);
        const w = Math.min(bmp.width - x, f.w * s);
        const h = Math.min(bmp.height - y, f.h * s);
        if (w < 100 || h < 100) return null;
        const shot = cardShot(bmp, x, y, w, h, { card: MAIN_MAX, edge: 1600 });
        return shot.found ? { card: shot.card, edge: shot.edge } : null;
      } finally {
        bmp.close();
      }
    } catch {
      return null;
    }
  }

  function work() {
    setBusy(waiting.current.length + running.current);
    while (waiting.current.length > 0 && running.current < PARALLEL) {
      const job = waiting.current.shift()!;
      running.current++;
      setBusy(waiting.current.length + running.current);
      void recognizeJob(job).finally(() => {
        running.current--;
        work();
      });
    }
  }

  async function recognizeJob(job: Job) {
    const fd = new FormData();
    fd.set("photo", job.blob, "karte.jpg");
    if (job.detail) fd.set("detail", job.detail, "rand.jpg");
    appendGray(fd, job.gray);
    if (gameRef.current) fd.set("game", gameRef.current);
    // Testfotos speichern (nur Team), damit jede Änderung am Scanner mit echten Fotos gemessen werden kann
    const stored = saveTestPhotos(userId, job);
    const r = await recognizePhoto(fd).catch(() => ({ error: "scan_failed" as const }));
    const paths = await stored;
    if ("error" in r) {
      const detail = `${t(`error.${r.error}`)}${"detail" in r && r.detail ? ` (${r.detail})` : ""}`;
      console.error("Scanner-Test", r);
      addRow({ key: job.key, photo: job.thumb, state: "failed", candidates: [], sure: false, ms: 0, open: false, detail, ...paths });
      if (r.error !== "scan_failed") setError(detail);
      return;
    }
    // Passt zu keiner Katalogkarte: trotzdem zeigen (Testseite), aber als „keine passende Karte“
    const weak = r.candidates.length === 0 || (r.via === "image" && r.candidates[0].fine < MIN_FINE);
    if (!weak) feedback(audio);
    addRow({ key: job.key, photo: job.thumb, state: "done", candidates: r.candidates, sure: r.sure && !weak, ms: r.ms, steps: r.steps, total: now() - job.started, open: false, weak, via: r.via, ...paths });
  }

  // --- Rahmen grün, sobald eine Karte darin liegt (Hilfe zum Ausrichten) ----------------------
  useEffect(() => {
    const id = window.setInterval(() => {
      const f = frame();
      if (!f) return;
      const seen = findCardIn(f.v, f.x, f.y, f.w, f.h).found;
      setCardSeen((old) => (old === seen ? old : seen));
      const darkNow = brightness(f.v, f.x, f.y, f.w, f.h) < DARK;
      setDark((old) => (old === darkNow ? old : darkNow));
    }, SEEN_MS);
    return () => window.clearInterval(id);
  }, []);

  // --- Antworten ---------------------------------------------------------------------------
  /** truth: richtige Karte als Verweis (aus Kandidat oder Suche), note: Freitext, wenn sie nicht zu finden war */
  function answer(row: Row, chosen: string | null, truth: string | null = null, note: string | null = null) {
    if (row.answer !== undefined) return;
    const picked = row.candidates.find((c) => c.id === chosen);
    const ids = row.candidates.map((c) => c.id);
    const next: Tally = {
      total: tally.total + 1,
      first: tally.first + (chosen !== null && chosen === ids[0] ? 1 : 0),
      shown: tally.shown + (chosen !== null ? 1 : 0),
    };
    setTally(next);
    try {
      localStorage.setItem(TALLY_KEY, JSON.stringify(next));
    } catch {
      // kein Speicher im Browser
    }
    updateRow(row.key, { answer: chosen, open: false, searching: false });
    void saveScanFeedback({
      shown: ids,
      chosen,
      game: gameRef.current || null,
      scores: row.candidates.map((c) => ({ emb: c.emb, fine: c.fine })),
      photo: row.photoPath ?? null,
      detail: row.detailPath ?? null,
      truth: picked?.ref ?? truth,
      note,
    });
  }

  function resetTally() {
    setTally({ total: 0, first: 0, shown: 0 });
    try {
      localStorage.removeItem(TALLY_KEY);
    } catch {
      // kein Speicher im Browser
    }
  }

  const pct = (n: number) => (tally.total ? `${Math.round((n / tally.total) * 100)} %` : "–");

  return (
    <div className="mx-auto max-w-lg space-y-3">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-sm text-cream/80">{t("intro")}</p>

      <div className="card flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm" aria-live="polite">
        <span>{t("tallyTotal", { count: tally.total })}</span>
        <span>{t("tallyFirst", { pct: pct(tally.first) })}</span>
        <span>{t("tallyShown", { pct: pct(tally.shown) })}</span>
        {tally.total > 0 && (
          <button type="button" onClick={resetTally} className="link ml-auto min-h-11 text-xs">
            {t("reset")}
          </button>
        )}
      </div>

      <div>
        <label htmlFor="scan-test-game" className="label">{t("game")}</label>
        <select
          id="scan-test-game"
          value={game}
          onChange={(e) => {
            const g = e.target.value as Game;
            setGame(g);
            gameRef.current = g;
          }}
          className="input"
        >
          <option value="pokemon">Pokémon</option>
          <option value="onepiece">One Piece</option>
          <option value="">{t("allGames")}</option>
        </select>
      </div>

      {/* Kamera bleibt immer an */}
      <div
        className="relative mx-auto overflow-hidden rounded-2xl border-[3px] border-ink bg-black"
        style={{ maxWidth: size ? `min(100%, calc(45vh * ${size.w / size.h}))` : undefined }}
      >
        <video
          ref={video}
          playsInline
          muted
          onLoadedMetadata={(e) => setSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
          className="block h-auto w-full"
        />
        {size && <Frame w={size.w} h={size.h} seen={cardSeen} />}
        <Latest row={rows[0]} busy={busy > 0} seen={cardSeen} dark={dark && !torch} />
        {torch !== null && (
          <button
            type="button"
            onClick={() => void toggleTorch()}
            aria-pressed={torch}
            aria-label={t("torch")}
            className={`absolute right-2 top-2 flex size-11 items-center justify-center rounded-xl ${torch ? "bg-sun text-ink" : "bg-black/60 text-white"}`}
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" /></svg>
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => void capture()} disabled={shooting} className="btn btn-primary flex-1 text-lg">
          {shooting ? t("reading") : t("shoot")}
        </button>
        {/* Kamera-App des Handys: schärfer, die kleine Nummer unten ist lesbar */}
        <label className={`btn btn-ghost flex-1 cursor-pointer ${shooting ? "pointer-events-none opacity-60" : ""}`}>
          {t("cameraApp")}
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={shooting} onChange={(e) => { void fromCameraApp(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      <p className="text-xs text-cream/70">{t("cameraAppHint")}</p>
      {error && <p role="alert" className="error">{error}</p>}

      {rows.length > 0 && <h2 className="text-lg font-bold">{t("listTitle")}</h2>}
      <ul className="space-y-2">
        {rows.map((row) => (
          <ResultRow
            key={row.key}
            row={row}
            onAnswer={(c, truth, note) => answer(row, c, truth, note)}
            onToggle={() => updateRow(row.key, { open: !row.open })}
            onSearch={() => updateRow(row.key, { searching: true })}
          />
        ))}
      </ul>
    </div>
  );
}

function ResultRow({
  row,
  onAnswer,
  onToggle,
  onSearch,
}: {
  row: Row;
  onAnswer: (chosen: string | null, truth?: string | null, note?: string | null) => void;
  onToggle: () => void;
  onSearch: () => void;
}) {
  const t = useTranslations("ScanTest");
  const first = row.candidates[0];
  const answered = row.answer !== undefined;
  return (
    <li className="card space-y-2 p-2">
      <div className="flex items-center gap-2">
        <img src={row.photo} alt={t("yourPhoto")} className="h-20 w-14 shrink-0 rounded object-cover" />
        {row.state === "reading" && <p className="text-sm text-cream/70">{t("reading")}</p>}
        {row.state === "failed" && <p className="text-sm text-danger">{row.detail ?? t("error.scan_failed")}</p>}
        {row.state === "done" && !first && <p className="text-sm text-cream/70">{t("nothing")}</p>}
        {row.state === "done" && first && (
          <>
            {first.image && <img src={first.image} alt="" className="h-20 w-14 shrink-0 rounded object-cover" />}
            <div className="min-w-0 flex-1 text-xs">
              <p className="truncate text-sm font-bold">{first.name}</p>
              <p className="text-cream/70">{first.set} {first.number} · {first.lang.toUpperCase()}</p>
              <p className="text-cream/60">
                {row.sure ? t("sure") : t("unsure")} · {t("time", { s: secs(row.total ?? row.ms) })}
                {row.via && <> · {t(`via.${row.via}`)}</>}
                {row.steps && (
                  <>
                    <br />
                    {t("steps", { upload: secs(Math.max(0, (row.total ?? row.ms) - row.ms)), image: secs(row.steps.image), reading: row.steps.reading === null ? "–" : secs(row.steps.reading), pictures: secs(row.steps.pictures) })}
                  </>
                )}
              </p>
            </div>
          </>
        )}
      </div>
      {row.state !== "reading" && !first && !answered && !row.searching && (
        <button type="button" onClick={onSearch} className="link min-h-11 text-xs">{t("searchTruth")}</button>
      )}
      {row.state === "done" && first && !answered && (
        <div className="flex items-center gap-3 text-xs text-cream/70">
          <span>{t("optional")}</span>
          <button type="button" onClick={() => onAnswer(first.id)} className="link min-h-11">{t("correct")}</button>
          <button type="button" onClick={onToggle} className="link min-h-11">{row.open ? t("hideOthers") : t("others")}</button>
        </div>
      )}
      {answered && (
        <p className="text-xs font-semibold text-cream/70">
          {row.answer === null ? t("answeredNone") : row.answer === first?.id ? t("answeredFirst") : t("answeredOther")}
        </p>
      )}
      {row.open && !answered && (
        <div className="space-y-2">
          <ul className="grid grid-cols-3 gap-2">
            {row.candidates.slice(1).map((c, i) => (
              <li key={c.id}>
                <button type="button" onClick={() => onAnswer(c.id)} className="flex w-full flex-col items-center gap-1 rounded-lg border-2 border-line p-1 text-center text-[11px]">
                  {c.image ? <img src={c.image} alt="" className="aspect-[63/88] w-full rounded object-cover" /> : <span className="flex aspect-[63/88] w-full items-center justify-center rounded bg-tint/5">?</span>}
                  <span className="font-bold">{i + 2}. {c.name}</span>
                  <span className="text-cream/70">{c.set} {c.number} · {c.lang.toUpperCase()}</span>
                </button>
              </li>
            ))}
          </ul>
          {!row.searching && <button type="button" onClick={onSearch} className="btn btn-ghost w-full">{t("none")}</button>}
        </div>
      )}
      {row.searching && !answered && <TruthSearch onPick={(ref) => onAnswer(null, ref)} onNote={(note) => onAnswer(null, null, note)} />}
    </li>
  );
}

/** Hinweis und letztes Ergebnis direkt im Kamerabild (ohne Scrollen sichtbar) */
function Latest({ row, busy, seen, dark }: { row: Row | undefined; busy: boolean; seen: boolean; dark: boolean }) {
  const t = useTranslations("ScanTest");
  const first = row?.candidates[0];
  return (
    <div className="absolute inset-x-0 bottom-0 space-y-1 bg-black/70 p-2 text-center text-sm font-semibold text-white" aria-live="polite">
      <p>{busy ? t("reading") : seen ? t("seen") : t("hold")}</p>
      {dark && <p className="text-xs font-normal text-sun">{t("dark")}</p>}
      {row?.state === "done" && first && (
        <p className="flex items-center justify-center gap-2 text-xs font-normal">
          {!row.weak && first.image && <img src={first.image} alt="" className="h-10 w-7 rounded object-cover" />}
          <span className="text-left">
            <span className="font-bold">{row.weak ? t("weak") : `${row.sure ? "✓ " : "? "}${first.name}`}</span>
            <br />
            {first.set} {first.number} · {first.lang.toUpperCase()}
          </span>
        </p>
      )}
      {row?.state === "failed" && <p className="text-xs font-normal">{row.detail ?? t("error.scan_failed")}</p>}
    </div>
  );
}

/** Kartenrahmen über dem Kamerabild, genau an der Stelle, die ausgewertet wird */
function Frame({ w, h, seen }: { w: number; h: number; seen: boolean }) {
  const r = frameRect(w, h);
  const pct = (a: number, b: number) => `${(a / b) * 100}%`;
  return (
    <div
      className={`pointer-events-none absolute rounded-xl border-4 shadow-[0_0_0_2000px_rgba(0,0,0,0.35)] transition-colors ${seen ? "border-ok" : "border-brand"}`}
      style={{ left: pct(r.x, w), top: pct(r.y, h), width: pct(r.w, w), height: pct(r.h, h) }}
    />
  );
}

/** Testfotos (Karte und unterer Rand) im Speicher „scan-tests“ ablegen; Pfade für die Rückmeldung */
async function saveTestPhotos(userId: string, job: Job): Promise<{ photoPath?: string; detailPath?: string }> {
  try {
    const supabase = createClient();
    const opts = { contentType: "image/jpeg", upsert: false };
    const photoPath = `${userId}/${job.key}_karte.jpg`;
    const detailPath = `${userId}/${job.key}_rand.jpg`;
    const [a, b] = await Promise.all([
      supabase.storage.from(TEST_BUCKET).upload(photoPath, job.blob, opts),
      job.detail ? supabase.storage.from(TEST_BUCKET).upload(detailPath, job.detail, opts) : Promise.resolve({ error: null }),
      // Ganzes Foto (nur Kamera-App): Fehler egal, es ist nur eine Hilfe für die Auswertung
      job.whole ? supabase.storage.from(TEST_BUCKET).upload(`${userId}/${job.key}_ganz.jpg`, job.whole, opts).catch(() => null) : null,
    ]);
    return { photoPath: a.error ? undefined : photoPath, detailPath: job.detail && !b.error ? detailPath : undefined };
  } catch (e) {
    console.error("Testfoto speichern", e);
    return {};
  }
}

/** Richtige Karte suchen, wenn sie nicht unter den Treffern war (Pokémon über die Kartensuche, sonst Freitext) */
function TruthSearch({ onPick, onNote }: { onPick: (ref: string) => void; onNote: (note: string) => void }) {
  const t = useTranslations("ScanTest");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CardHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  async function search() {
    if (!q.trim()) return;
    setBusy(true);
    const r = await findCards(q).catch(() => ({ error: "card_search_failed" as const }));
    setHits("hits" in r ? r.hits.slice(0, 9) : []);
    setBusy(false);
  }
  return (
    <div className="space-y-2 rounded-lg border-2 border-line p-2">
      <p className="text-xs font-semibold">{t("truthTitle")}</p>
      <div className="flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void search()}
          placeholder={t("truthPlaceholder")}
          className="input min-w-0 flex-1"
          aria-label={t("truthTitle")}
        />
        <button type="button" onClick={() => void search()} disabled={busy} className="btn btn-primary">{t("truthSearch")}</button>
      </div>
      {hits && hits.length === 0 && <p className="text-xs text-cream/70">{t("truthNone")}</p>}
      {hits && hits.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => onPick(pokemonCardRef(h.id))} className="flex w-full flex-col items-center gap-1 rounded-lg border-2 border-line p-1 text-center text-[11px]">
                {h.image ? <img src={h.image} alt="" className="aspect-[63/88] w-full rounded object-cover" /> : <span className="flex aspect-[63/88] w-full items-center justify-center rounded bg-tint/5">?</span>}
                <span className="font-bold">{h.name}</span>
                <span className="text-cream/70">{h.set} {h.number}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => onNote(q.trim() || "?")} className="link min-h-11 text-xs">{t("truthAsText")}</button>
    </div>
  );
}

/** Darunter ist es zu dunkel für scharfe Fotos (mittlere Helligkeit 0–255) */
const DARK = 70;

/** Mittlere Helligkeit eines Ausschnitts (aus einem 16 × 16 Punkte kleinen Bild) */
function brightness(src: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, x, y, w, h, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  return sum / 256;
}
