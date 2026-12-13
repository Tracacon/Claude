"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getSessionUser } from "../auth";
import { dealerCodeAllowed } from "../dealer-portal-server";
import { portalMode } from "../dealer-portal";
import { postLoginDestination } from "../post-login";
import { createClient } from "../supabase/server";
import { emailSchema, otpSchema } from "../validation";

export type DealerLogin = { step:"email" | "code"; email?:string; problem?:"emailError" | "codeError" | "offline" };

export async function dealerLogin(_previous: DealerLogin, form: FormData): Promise<DealerLogin> {
  const locale = await getLocale();
  if (portalMode() !== "active") return {step:"email", problem:"offline"};
  if (await getSessionUser()) return redirect({href:"/haendler",locale});
  const field = emailSchema.safeParse({email:form.get("email")});
  if (!field.success) return {step:"email",problem:"emailError"};
  const email = field.data.email;
  const intent = form.get("intent");
  if (intent === "back") return {step:"email",email};
  if (intent === "send") {
    // Gleiche Antwort bei unbekannten Adressen. Kein Kennwort aus Odoo und kein Admin-Anmeldelink.
    try {
      if (await dealerCodeAllowed(email)) {
        const supabase = await createClient();
        await supabase.auth.signInWithOtp({email, options:{shouldCreateUser:true}});
      }
    } catch { /* Keine Rückschlüsse auf ein bestehendes Konto ermöglichen. */ }
    return {step:"code",email};
  }
  const input = otpSchema.safeParse({email,token:String(form.get("token") ?? "").replace(/\s/g,"")});
  const invalid = {step:"code",email,problem:"codeError"} as const;
  if (intent !== "verify" || !input.success || !(await dealerCodeAllowed(email))) return invalid;
  const supabase = await createClient();
  const {data,error} = await supabase.auth.verifyOtp({ ...input.data, type:"email" });
  if (error || !data.user) return invalid;
  const destination = await postLoginDestination(data.user.id,locale);
  return redirect({...destination, href:destination.href === "/profil" ? "/haendler" : destination.href});
}
