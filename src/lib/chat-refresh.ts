/** Browserseitiger Chat: nur sichtbare Seiten laden nach; nie zwei Polls gleichzeitig. */
export function startVisiblePolling(
  task: (signal: AbortSignal) => Promise<void>,
  delay: () => number,
  page: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener"> = document,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: AbortController | null = null;
  let requested = false;
  let disposed = false;

  function clearTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function schedule() {
    clearTimer();
    if (!disposed && !active && page.visibilityState === "visible") timer = setTimeout(refresh, delay());
  }

  /** Sofort nach Rückkehr/Reconnect; mehrere Signale während einer Anfrage bündeln. */
  function refresh() {
    if (disposed || page.visibilityState !== "visible") return;
    clearTimer();
    if (active) {
      requested = true;
      return;
    }
    const controller = new AbortController();
    active = controller;
    void (async () => {
      try {
        await task(controller.signal);
      } catch {
        // Verbindungsfehler gehören zur normalen Polling-Wiederholung.
      } finally {
        if (active === controller) active = null;
        if (disposed) return;
        const again = requested;
        requested = false;
        if (again) refresh();
        else schedule();
      }
    })();
  }

  function visibility() {
    if (page.visibilityState === "visible") refresh();
    else {
      clearTimer();
      requested = false;
      active?.abort();
    }
  }

  page.addEventListener("visibilitychange", visibility);
  schedule();
  return {
    refresh,
    reschedule: schedule,
    dispose: () => {
      disposed = true;
      clearTimer();
      active?.abort();
      page.removeEventListener("visibilitychange", visibility);
    },
  };
}

/** Ein Gruppen-Burst im Postfach soll höchstens einen Router-Refresh auslösen. */
export function createVisibleRefreshQueue(
  refresh: () => void,
  page: Pick<Document, "visibilityState"> = document,
  delay = 300,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    request() {
      if (page.visibilityState !== "visible" || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (page.visibilityState === "visible") refresh();
      }, delay);
    },
    dispose() {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
