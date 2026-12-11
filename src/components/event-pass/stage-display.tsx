"use client";

import { useState } from "react";

type Output = Screen & { label?: string; isPrimary?: boolean };
type ScreenDetails = { screens: readonly Output[] };
type ManagedWindow = Window & { getScreenDetails?: () => Promise<ScreenDetails> };

export type StageDisplayCopy = {
  find: string; current: string; hint: string; unsupported: string;
  unavailable: string; screen: string; main: string; exitHint: string;
};

export function StageDisplay({ getStage, copy }: { getStage: () => HTMLElement | null; copy: StageDisplayCopy }) {
  const [screens, setScreens] = useState<readonly Output[]>([]);
  const [message, setMessage] = useState("");

  async function findScreens() {
    const currentWindow: ManagedWindow = window;
    if (!currentWindow.getScreenDetails) {
      setMessage(copy.unsupported);
      return;
    }
    try {
      const details = await currentWindow.getScreenDetails();
      setScreens(details.screens);
      setMessage(details.screens.length > 1 ? "" : copy.unsupported);
    } catch {
      setMessage(copy.unsupported);
    }
  }

  async function fullscreen(screen?: Output) {
    try {
      const stage = getStage();
      if (!stage) return;
      const options: FullscreenOptions & { screen?: Output } = { navigationUI: "hide", screen };
      await stage.requestFullscreen(options);
      setMessage("");
    } catch {
      setMessage(copy.unavailable);
    }
  }

  return <div className="tc-stage-controls" data-stage-controls>
    <div className="tc-stage-buttons">
      <button type="button" className="tc-stage-primary" onClick={() => void fullscreen()}>{copy.current}</button>
      <button type="button" className="tc-stage-secondary" onClick={() => void findScreens()}>{copy.find}</button>
      {screens.length > 1 && screens.map((screen, i) => <button key={i} type="button" className="tc-stage-secondary" onClick={() => void fullscreen(screen)}>
        {screen.label || `${copy.screen} ${i + 1}`}{screen.isPrimary ? ` (${copy.main})` : ""}
      </button>)}
    </div>
    <p>{copy.hint} <strong>{copy.exitHint}</strong></p>
    {message && <p role="status">{message}</p>}
  </div>;
}
