"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";

/** Kleine Leiste am Monitor. Sie erscheint nur beim Öffnen und bei Mausbewegung, nie im Vollbild. */
export function MonitorBar({ fullscreen, children }: { fullscreen: () => Promise<boolean>; children?: ReactNode }) {
  const t = useTranslations("Monitor");
  const [show, setShow] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let timer = setTimeout(() => setShow(false), 7000);
    const wake = () => {
      setShow(true);
      clearTimeout(timer);
      timer = setTimeout(() => setShow(false), 3500);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("keydown", wake);
    return () => { clearTimeout(timer); window.removeEventListener("pointermove", wake); window.removeEventListener("keydown", wake); };
  }, []);
  return <div className="tc-monitor-bar" data-show={show}>
    <button type="button" className="tc-monitor-button" onClick={async () => setFailed(!await fullscreen())}>{t("startFull")}</button>
    {children}
    <span>{t(failed ? "fullFailed" : "barHint")}</span>
  </div>;
}
