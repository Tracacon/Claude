"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { makeQrDetector, type Detector } from "@/components/scan/station-qr";
import { useRouter } from "@/i18n/navigation";
import { tick } from "@/lib/haptic";
import { labelCodeFromQr } from "@/lib/labels-shared";

/**
 * Kamera für den Verkauf am Stand: sucht nur nach QR-Codes von Etiketten dieser App.
 * Startet sofort (ohne Knopf), damit nach einem Verkauf gleich das nächste Etikett gescannt werden kann.
 */
export function LabelCamera() {
  const t = useTranslations("Labels");
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "on" | "error" | "found">("starting");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let detector: Detector | null = null;
    let busy = false;
    const canvas = document.createElement("canvas");

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
      } catch {
        if (!stopped) setState("error");
        return;
      }
      const v = video.current;
      if (stopped || !v) return stream.getTracks().forEach((x) => x.stop());
      v.srcObject = stream;
      void v.play().catch(() => undefined);
      setState("on");
      timer = window.setInterval(async () => {
        if (stopped || busy || v.readyState < 2 || !v.videoWidth) return;
        busy = true;
        try {
          detector ??= await makeQrDetector();
          const scale = Math.min(1, 800 / v.videoWidth);
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          canvas.getContext("2d", { willReadFrequently: true })?.drawImage(v, 0, 0, canvas.width, canvas.height);
          for (const text of await detector(canvas)) {
            const code = labelCodeFromQr(text, window.location.host);
            if (code && !stopped) {
              stopped = true;
              tick();
              setState("found");
              router.push(`/e/${code}`);
              break;
            }
          }
        } catch {
          // Ein Bild ohne Erfolg ist kein Fehler; beim nächsten Takt erneut versuchen
        } finally {
          busy = false;
        }
      }, 300);
    })();

    return () => {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((x) => x.stop());
    };
  }, [attempt, router]);

  return (
    <section className="space-y-3">
      <div className="relative aspect-[3/4] max-h-[60vh] w-full overflow-hidden rounded-2xl border-[3px] border-ink bg-black">
        <video ref={video} muted playsInline autoPlay className="size-full object-cover" aria-label={t("cameraLabel")} />
        {state === "on" && <div aria-hidden className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80" />}
        {state !== "on" && (
          <p className="absolute inset-0 grid place-items-center p-6 text-center font-semibold text-white" role="status">
            {state === "starting" ? t("cameraStarting") : state === "found" ? t("cameraFound") : t("cameraError")}
          </p>
        )}
      </div>
      {state === "error" ? (
        <button type="button" className="btn-primary w-full" onClick={() => { setState("starting"); setAttempt((n) => n + 1); }}>{t("cameraRetry")}</button>
      ) : (
        <p className="text-center text-cream/85">{t("cameraHint")}</p>
      )}
    </section>
  );
}
