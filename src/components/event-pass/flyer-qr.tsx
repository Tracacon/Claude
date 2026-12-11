"use client";

import { useState } from "react";
import QRCode from "qrcode";

export function FlyerQr({ href, copy }: { href: string; copy: { export: string; failure: string; hint: string } }) {
  const [failed, setFailed] = useState(false);

  async function download() {
    try {
      const url = new URL(href, window.location.origin).href;
      const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 4 });
      const link = document.createElement("a");
      const blob = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      link.href = blob;
      link.download = "tracacon-messepass-qr.svg";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blob), 5000);
      setFailed(false);
    } catch { setFailed(true); }
  }

  return <section className="mb-5 grid gap-2 rounded-xl border-2 border-ink bg-night-2 p-4">
    <button className="min-h-11 justify-self-start font-black underline" type="button" onClick={() => void download()}>{copy.export}</button>
    <p>{copy.hint}</p>
    {failed && <p role="status">{copy.failure}</p>}
  </section>;
}
