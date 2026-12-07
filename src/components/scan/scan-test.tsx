"use client";
/* eslint-disable @next/next/no-img-element -- Kamerabild und Kartenbilder aus der Kartendatenbank */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { recognizePhoto, saveScanFeedback, type RecognizeCandidate } from "@/lib/actions/recognize";
import { frameRect, sharpness, toGray } from "@/lib/scan-detect";

/**
 * Testseite für die eigene Kartenerkennung (Bildvergleich + Feinvergleich).
 * Karte in den Rahmen halten, „Foto“ tippen, unter den gezeigten Treffern die richtige Karte antippen.
 * Die Trefferquote steht oben (auf diesem Gerät) und wird zusätzlich gespeichert.
 */

const SHOTS = 3;
const SHOT_GAP_MS = 120;
const MAIN_MAX = 1600;
/** Höhe des Graustufenbilds für den Feinvergleich (wie im Selbsttest des Katalogs) */
const GRAY_HEIGHT = 240;
const TALLY_KEY = "tracacon-scan-test";

type Game = "" | "pokemon" | "onepiece";
type Tally = { total: number; first: number; shown: number };
type Result = { photo: string; candidates: RecognizeCandidate[]; sure: boolean; ms: number };

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function crop(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, scale: number) {
  const c = canvasOf(sw * scale, sh * scale);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

function grayOf(c: HTMLCanvasElement) {
  const small = crop(c, 0, 0, c.width, c.height, GRAY_HEIGHT / c.height);
  const data = toGray(small.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, small.width, small.height).data);
  return { data: new Uint8Array(data), width: small.width, height: small.height };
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
  const [game, setGame] = useState<Game>("pokemon");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  // Nur im Browser geladen (scan-test-loader.tsx): Der Zähler kann direkt aus dem Browser-Speicher kommen
  const [tally, setTally] = useState<Tally>(loadTally);
  /** Größe des Kamerabilds: Der Rahmen wird daraus genau so berechnet wie der ausgewertete Ausschnitt */
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  }, []);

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
    return stopCamera;
  }, [startCamera, stopCamera, t]);

  /** Bild aus dem Kartenrahmen (wie im Scan-Modus: Rahmen plus 6 % Rand), das schärfste von drei */
  async function grab(): Promise<HTMLCanvasElement | null> {
    let best: { c: HTMLCanvasElement; score: number } | null = null;
    for (let i = 0; i < SHOTS; i++) {
      if (i > 0) await sleep(SHOT_GAP_MS);
      const v = video.current;
      if (!v || v.readyState < 2 || !v.videoWidth) continue;
      const r = frameRect(v.videoWidth, v.videoHeight);
      const mx = r.w * 0.06;
      const my = r.h * 0.06;
      const x = Math.max(0, r.x - mx);
      const y = Math.max(0, r.y - my);
      const c = crop(v, x, y, Math.min(v.videoWidth - x, r.w + 2 * mx), Math.min(v.videoHeight - y, r.h + 2 * my), 1);
      const g = grayOf(c);
      const score = sharpness(g.data as unknown as Uint8ClampedArray, g.width, g.height);
      if (!best || score > best.score) best = { c, score };
    }
    return best?.c ?? null;
  }

  async function shoot() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const c = await grab();
      if (!c) {
        setError(t("cameraError"));
        return;
      }
      const main = crop(c, 0, 0, c.width, c.height, Math.min(1, MAIN_MAX / Math.max(c.width, c.height)));
      const blob = await new Promise<Blob | null>((res) => main.toBlob(res, "image/jpeg", 0.88));
      const gray = grayOf(c);
      if (!blob) {
        setError(t("failed"));
        return;
      }
      const fd = new FormData();
      fd.set("photo", blob, "karte.jpg");
      fd.set("gray", new Blob([gray.data as BlobPart], { type: "application/octet-stream" }), "grau.bin");
      fd.set("gw", String(gray.width));
      fd.set("gh", String(gray.height));
      if (game) fd.set("game", game);
      const r = await recognizePhoto(fd).catch(() => ({ error: "scan_failed" as const }));
      if ("error" in r) {
        setError(t(`error.${r.error}`));
        return;
      }
      setResult({ photo: main.toDataURL("image/jpeg", 0.7), ...r });
    } finally {
      setBusy(false);
    }
  }

  function answer(chosen: string | null) {
    if (!result) return;
    const ids = result.candidates.map((c) => c.id);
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
    void saveScanFeedback({ shown: ids, chosen, game: game || null, scores: result.candidates.map((c) => ({ emb: c.emb, fine: c.fine })) });
    setResult(null);
  }

  function resetTally() {
    const empty = { total: 0, first: 0, shown: 0 };
    setTally(empty);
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
        <select id="scan-test-game" value={game} onChange={(e) => setGame(e.target.value as Game)} className="input">
          <option value="pokemon">Pokémon</option>
          <option value="onepiece">One Piece</option>
          <option value="">{t("allGames")}</option>
        </select>
      </div>

      {result ? (
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <img src={result.photo} alt={t("yourPhoto")} className="w-24 rounded-lg border-[3px] border-ink" />
            <p className="text-sm text-cream/80">
              {result.sure ? t("sure") : t("unsure")}
              <br />
              {t("time", { ms: result.ms })}
            </p>
          </div>
          <p className="font-semibold">{t("which")}</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {result.candidates.map((c, i) => (
              <li key={c.id}>
                <button type="button" onClick={() => answer(c.id)} className="card flex w-full flex-col items-center gap-1 p-2 text-center text-xs">
                  {c.image ? <img src={c.image} alt="" className="aspect-[63/88] w-full rounded object-cover" /> : <span className="flex aspect-[63/88] w-full items-center justify-center rounded bg-tint/5">?</span>}
                  <span className="font-bold">{i + 1}. {c.name}</span>
                  <span className="text-cream/70">{c.set} {c.number} · {c.lang.toUpperCase()}</span>
                  <span className="text-cream/60">{t("scores", { emb: Math.round(c.emb * 100), fine: Math.round(c.fine * 100) })}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => answer(null)} className="btn btn-ghost w-full">{t("none")}</button>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className="relative mx-auto overflow-hidden rounded-2xl border-[3px] border-ink bg-black"
            style={{ maxWidth: size ? `min(100%, calc(62vh * ${size.w / size.h}))` : undefined }}
          >
            <video
              ref={video}
              playsInline
              muted
              onLoadedMetadata={(e) => setSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
              className="block h-auto w-full"
            />
            {size && <Frame w={size.w} h={size.h} />}
          </div>
          <button type="button" onClick={() => void shoot()} disabled={busy} className="btn btn-primary w-full">
            {busy ? t("reading") : t("shoot")}
          </button>
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

/** Kartenrahmen über dem Kamerabild, genau an der Stelle, die ausgewertet wird */
function Frame({ w, h }: { w: number; h: number }) {
  const r = frameRect(w, h);
  const pct = (a: number, b: number) => `${(a / b) * 100}%`;
  return (
    <div
      className="pointer-events-none absolute rounded-xl border-4 border-brand shadow-[0_0_0_2000px_rgba(0,0,0,0.35)]"
      style={{ left: pct(r.x, w), top: pct(r.y, h), width: pct(r.w, w), height: pct(r.h, h) }}
    />
  );
}
