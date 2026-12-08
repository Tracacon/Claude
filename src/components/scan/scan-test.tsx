"use client";
/* eslint-disable @next/next/no-img-element -- Kamerabild und Kartenbilder aus der Kartendatenbank */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { recognizePhoto, saveScanFeedback, type RecognizeCandidate } from "@/lib/actions/recognize";
import { SIG_H, SIG_W, detect, frameRect, initialDetector, markBlank, sharpness, toGray, type DetectorState } from "@/lib/scan-detect";
import { appendGray, findCardIn, grayForMatch } from "./gray";

/**
 * Testseite für die eigene Kartenerkennung (Bildvergleich + Feinvergleich).
 * Scannt fortlaufend wie der Scan-Modus: Liegt eine neue Karte ruhig im Rahmen, wird sie erkannt.
 * Die Ergebnisse sammeln sich in einer Liste; dort tippt man nebenbei an, welche Karte richtig war.
 * Die Kamera bleibt die ganze Zeit an (einmal erlauben genügt, solange die Seite offen ist).
 */

const TICK_MS = 140;
const SHOTS = 3;
const SHOT_GAP_MS = 70;
const PARALLEL = 3;
const MAX_WAITING = 4;
const MAIN_MAX = 1600;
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
  /** Antwort: Kennung der richtigen Karte, null = nicht dabei, undefined = noch offen */
  answer?: string | null;
  open: boolean;
  /** Fehlermeldung (mit Schritt, in dem es hakte) */
  detail?: string;
};

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const newKey = () => Math.random().toString(36).slice(2, 10);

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

export function ScanTest() {
  const t = useTranslations("ScanTest");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const detector = useRef<DetectorState>(initialDetector());
  const capturing = useRef(false);
  const running = useRef(0);
  const waiting = useRef<{ key: string; thumb: string; blob: Blob; gray: ReturnType<typeof grayForMatch>; sig: Uint8ClampedArray }[]>([]);
  const gameRef = useRef<Game>("pokemon");
  const [game, setGame] = useState<Game>("pokemon");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  // Nur im Browser geladen (scan-test-loader.tsx): Der Zähler kann direkt aus dem Browser-Speicher kommen
  const [tally, setTally] = useState<Tally>(loadTally);
  /** Größe des Kamerabilds: Der Rahmen wird daraus genau so berechnet wie der ausgewertete Ausschnitt */
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(0);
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
      const caps = (track.getCapabilities?.() ?? {}) as { focusMode?: string[] };
      if (caps.focusMode?.includes("continuous")) {
        await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
      }
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    void startCamera().then((ok) => {
      if (!ok) setError(t("cameraError"));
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

  function signature() {
    const f = frame(0);
    if (!f) return null;
    const c = crop(f.v, f.r.x, f.r.y, f.r.w, f.r.h, 1);
    const small = crop(c, 0, 0, c.width, c.height, SIG_W / c.width);
    const sig = toGray(small.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, SIG_W, SIG_H).data);
    c.width = 0;
    small.width = 0;
    return sig;
  }

  /** Karte fotografieren: das schärfste von drei Bildern */
  async function capture(sig: Uint8ClampedArray) {
    if (capturing.current) return;
    capturing.current = true;
    try {
      let best: { c: HTMLCanvasElement; gray: ReturnType<typeof grayForMatch>; score: number } | null = null;
      for (let i = 0; i < SHOTS; i++) {
        if (i > 0) await sleep(SHOT_GAP_MS);
        const f = frame();
        if (!f) continue;
        const c = crop(f.v, f.x, f.y, f.w, f.h, Math.min(1, MAIN_MAX / Math.max(f.w, f.h)));
        const gray = grayForMatch(c);
        const score = sharpness(gray.data as unknown as Uint8ClampedArray, gray.width, gray.height);
        if (!best || score > best.score) best = { c, gray, score };
      }
      if (!best) return;
      const blob = await new Promise<Blob | null>((res) => best.c.toBlob(res, "image/jpeg", 0.88));
      if (!blob) return;
      const key = newKey();
      const thumb = crop(best.c, 0, 0, best.c.width, best.c.height, 120 / best.c.width).toDataURL("image/jpeg", 0.7);
      waiting.current.push({ key, thumb, blob, gray: best.gray, sig });
      work();
    } finally {
      capturing.current = false;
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

  async function recognizeJob(job: { key: string; thumb: string; blob: Blob; gray: ReturnType<typeof grayForMatch>; sig: Uint8ClampedArray }) {
    const fd = new FormData();
    fd.set("photo", job.blob, "karte.jpg");
    appendGray(fd, job.gray);
    if (gameRef.current) fd.set("game", gameRef.current);
    const r = await recognizePhoto(fd).catch(() => ({ error: "scan_failed" as const }));
    if ("error" in r) {
      const detail = `${t(`error.${r.error}`)}${"detail" in r && r.detail ? ` (${r.detail})` : ""}`;
      console.error("Scanner-Test", r);
      addRow({ key: job.key, photo: job.thumb, state: "failed", candidates: [], sure: false, ms: 0, open: false, detail });
      if (r.error !== "scan_failed") setError(detail);
      return;
    }
    // Passt zu keiner Karte (z. B. etwas Rechteckiges, aber keine Sammelkarte): nichts anzeigen, Bild künftig überspringen
    if (r.candidates.length === 0 || r.candidates[0].fine < MIN_FINE) {
      detector.current = markBlank(detector.current, job.sig);
      return;
    }
    feedback(audio);
    addRow({ key: job.key, photo: job.thumb, state: "done", candidates: r.candidates, sure: r.sure, ms: r.ms, open: false });
  }

  // --- Laufender Scan --------------------------------------------------------------------
  useEffect(() => {
    const id = window.setInterval(() => {
      const sig = signature();
      const f = frame();
      if (!sig || !f) return;
      // Nur auslösen, wenn wirklich eine Karte im Rahmen liegt (Umriss im Kartenformat), nicht bei Boden oder Schuhen
      const seen = findCardIn(f.v, f.x, f.y, f.w, f.h).found;
      setCardSeen((old) => (old === seen ? old : seen));
      const prev = detector.current;
      const r = detect(prev, sig);
      if (r.capture && !seen) {
        // Ruhig, aber keine Karte: nicht als gescannt merken, beim nächsten Bild erneut prüfen
        detector.current = { ...r.state, lastScanned: prev.lastScanned, changed: prev.changed, stillCount: prev.stillCount };
        return;
      }
      detector.current = r.state;
      if (r.capture && waiting.current.length < MAX_WAITING && !capturing.current) void capture(sig);
    }, TICK_MS);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- läuft, solange die Seite offen ist
  }, []);

  // --- Antworten ---------------------------------------------------------------------------
  function answer(row: Row, chosen: string | null) {
    if (row.answer !== undefined) return;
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
    updateRow(row.key, { answer: chosen, open: false });
    void saveScanFeedback({ shown: ids, chosen, game: gameRef.current || null, scores: row.candidates.map((c) => ({ emb: c.emb, fine: c.fine })) });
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
        <Latest row={rows[0]} busy={busy > 0} seen={cardSeen} />
      </div>
      {error && <p role="alert" className="error">{error}</p>}

      {rows.length > 0 && <h2 className="text-lg font-bold">{t("listTitle")}</h2>}
      <ul className="space-y-2">
        {rows.map((row) => (
          <ResultRow key={row.key} row={row} onAnswer={(c) => answer(row, c)} onToggle={() => updateRow(row.key, { open: !row.open })} />
        ))}
      </ul>
    </div>
  );
}

function ResultRow({ row, onAnswer, onToggle }: { row: Row; onAnswer: (chosen: string | null) => void; onToggle: () => void }) {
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
                {row.sure ? t("sure") : t("unsure")} · {t("time", { ms: row.ms })}
              </p>
            </div>
          </>
        )}
      </div>
      {row.state === "done" && first && !answered && (
        <div className="flex gap-2">
          <button type="button" onClick={() => onAnswer(first.id)} className="btn btn-primary flex-1">{t("correct")}</button>
          <button type="button" onClick={onToggle} className="btn btn-ghost flex-1">{row.open ? t("hideOthers") : t("others")}</button>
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
          <button type="button" onClick={() => onAnswer(null)} className="btn btn-ghost w-full">{t("none")}</button>
        </div>
      )}
    </li>
  );
}

/** Hinweis und letztes Ergebnis direkt im Kamerabild (ohne Scrollen sichtbar) */
function Latest({ row, busy, seen }: { row: Row | undefined; busy: boolean; seen: boolean }) {
  const t = useTranslations("ScanTest");
  const first = row?.candidates[0];
  return (
    <div className="absolute inset-x-0 bottom-0 space-y-1 bg-black/70 p-2 text-center text-sm font-semibold text-white" aria-live="polite">
      <p>{busy ? t("reading") : seen ? t("seen") : t("hold")}</p>
      {row?.state === "done" && first && (
        <p className="flex items-center justify-center gap-2 text-xs font-normal">
          {first.image && <img src={first.image} alt="" className="h-10 w-7 rounded object-cover" />}
          <span className="text-left">
            <span className="font-bold">{row.sure ? "✓ " : "? "}{first.name}</span>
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
