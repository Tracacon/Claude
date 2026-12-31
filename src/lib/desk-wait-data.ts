import "server-only";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";
export async function readDeskWaitEnabled(event: string, rehearsal: boolean) {
  if (!z.uuid().safeParse(event).success) return false;
  try { const {data,error}=await (await createClient()).rpc("desk_wait_enabled",{p_event:event,p_rehearsal:rehearsal}); return !error && data===true; } catch { return false; }
}
