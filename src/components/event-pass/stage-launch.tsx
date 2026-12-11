"use client";

import { useState } from "react";

export function StageLaunch({ href, label, fallback, blocked }: {
  href: string; label: string; fallback: string; blocked: string;
}) {
  const [unavailable, setUnavailable] = useState(false);

  function openStage() {
    // Das eigene Fenster lässt sich verschieben, ohne die Teamsteuerung mitzunehmen.
    const stage = window.open("about:blank", "_blank", "popup,width=1080,height=740");
    setUnavailable(!stage);
    if (!stage) return;
    stage.opener = null;
    stage.location.replace(href);
  }

  return <div className="flex flex-wrap items-center gap-x-4">
    <button type="button" onClick={openStage} className="min-h-12 rounded-lg border-2 border-ink bg-btn px-4 font-black text-on-btn">
      {label}
    </button>
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center font-bold underline">{fallback}</a>
    {unavailable && <p role="status" className="w-full">{blocked}</p>}
  </div>;
}
