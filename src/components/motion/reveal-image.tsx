"use client";
/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text -- Bilder kommen direkt aus Supabase Storage; alt kommt vom Aufrufer */

import type { ComponentProps } from "react";

/** Beobachtet ein noch ladendes Bild: erst Schimmer, dann deckt der Schimmer das Bild auf. Fertige Bilder bleiben unberührt. */
function watch(img: HTMLImageElement | null) {
  if (!img || img.complete) return;
  img.dataset.reveal = "laden";
  const done = () => { img.dataset.reveal = "zeigen"; };
  const failed = () => { delete img.dataset.reveal; };
  img.addEventListener("load", done);
  img.addEventListener("error", failed);
  return () => {
    img.removeEventListener("load", done);
    img.removeEventListener("error", failed);
  };
}

/** Bild mit Schimmer-Übergabe (Feed, Marktplatz). Ohne Skript ein ganz normales Bild. */
export function RevealImage(props: Omit<ComponentProps<"img">, "ref"> & { alt: string }) {
  return <img {...props} ref={watch} />;
}
