"use client";

import { useActionState } from "react";
import { claimNycsBooking, type ClaimState } from "@/lib/actions/dealer-selfclaim";
import { Link } from "@/i18n/navigation";

export function DealerSelfClaimForm({locale,pendingRequest}:{locale:string;pendingRequest:boolean}) {
  const [state,action,pending] = useActionState<ClaimState,FormData>(claimNycsBooking,{});
  const de=locale==="de";
  return <form action={action} data-testid="nycs-self-claim" className="space-y-2 rounded-xl border border-brand-ink/30 bg-night-2 p-3">
    <h3 className="font-bold">{de?"Tisch für die New Year Cardshow gebucht?":"Booked a table for the New Year Cardshow?"}</h3>
    <p className="text-sm">{de?"Wenn dein App-Konto dieselbe bestätigte E-Mail-Adresse wie die bereits freigegebene Tischbuchung hat, kannst du sie selbst zuordnen.":"If your app account uses the same verified email as your already released table booking, you can link it yourself."}</p>
    <button className="btn-primary w-full" disabled={pending||state.status==="ok"}>{pending?(de?"Wird geprüft …":"Checking …"):(de?"Meine Tischbuchung zuordnen":"Link my table booking")}</button>
    {state.status==="not_eligible"&&<p role="status" className="text-sm">{pendingRequest ? (de?"Keine eindeutige freigegebene Buchung gefunden. Dein Antrag bleibt bestehen; das Team prüft ihn.":"No matching released booking. Your request remains pending for the team.") : (de?"Keine eindeutige freigegebene Buchung gefunden. Bitte prüfe deine Buchungs-E-Mail oder stell unten einen Antrag.":"No matching released booking. Check your booking email or use the request form below.")}</p>}
    {state.status==="error"&&<p role="alert" className="error">{de?"Das hat nicht geklappt. Bitte versuch es erneut oder wende dich ans Team.":"Could not connect. Try again or contact the team."}</p>}
    {state.status==="ok"&&<p role="status" className="font-semibold">{de?"Dein Händlerzugang ist freigegeben.":"Your dealer access has been approved."} <Link href="/haendler/catering" className="link">{de?"Stand-Catering":"Stand catering"}</Link></p>}
  </form>;
}
