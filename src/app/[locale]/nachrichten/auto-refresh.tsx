"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { createVisibleRefreshQueue } from "@/lib/chat-refresh";

/** Lädt die Übersicht neu, sobald eine neue Nachricht eintrifft (Echtzeit), sonst alle 20 Sekunden. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const client = createClient();
    let live = false;
    let disposed = false;
    const queue = createVisibleRefreshQueue(() => { if (!disposed) router.refresh(); });
    const channel = client
      .channel("inbox")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => { if (!disposed) queue.request(); })
      .subscribe((status) => {
        if (disposed) return;
        const connected = status === "SUBSCRIBED";
        if (connected && !live) queue.request();
        live = connected;
      });
    const timer = setInterval(() => {
      if (!live) queue.request();
    }, 20000);
    const onVisible = () => queue.request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      queue.dispose();
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
      void client.removeChannel(channel);
    };
  }, [router]);
  return null;
}
