import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ListingForm } from "@/components/listing-form";
import { redirect } from "@/i18n/navigation";
import { canUseScanner, requireProfile } from "@/lib/auth";
import { ensureEventsFresh, getEvents, getListingEvents } from "@/lib/events";
import { bringSelection } from "@/lib/bring";
import { getListing } from "@/lib/listings";
import { getMyBinders } from "@/lib/binders";
import { centsToInput, RETURN_PATTERN } from "@/lib/marketplace";
import { BackTarget } from "@/components/back-target";
import { SET_CODES } from "@/lib/set-codes";
import { createClient } from "@/lib/supabase/server";

/** Lädt den privaten eigenen Schätzwert der Karte (nur Eigentümer, still null vor Migration). */
async function getOwnEstimatedValueCents(nickname: string | null, listingId: string): Promise<number | null> {
  if (!nickname) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_collection_valuation_data", { p_nickname: nickname });
  if (error || !data || typeof data !== "object") return null;
  const payload = data as { allowed?: boolean; is_owner?: boolean; items?: { id: string; estimated_value_cents: number | null }[] };
  if (!payload.allowed || !payload.is_owner || !Array.isArray(payload.items)) return null;
  const hit = payload.items.find((x) => x.id === listingId);
  return hit?.estimated_value_cents ?? null;
}

export async function generateMetadata({ params }: PageProps<"/[locale]/marktplatz/[id]/bearbeiten">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Listing" });
  return { title: t("editTitle") };
}

export default async function EditListingPage({ params, searchParams }: PageProps<"/[locale]/marktplatz/[id]/bearbeiten">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  // Parallel laden, damit die Seite schneller da ist
  const [profile, data] = await Promise.all([requireProfile(), getListing(id)]);
  if (!data || !data.is_owner) notFound();
  if (data.listing.status === "removed") redirect({ href: `/marktplatz/${id}`, locale });

  const l = data.listing;
  // Aus dem Binder (Schnell-Markieren → Ergänzen) kommt ?zurueck=<Binder-Adresse>
  const sp = await searchParams;
  const back = sp.zurueck;
  const wantOffer = typeof sp.angebot === "string" && ["collection", "trade", "sell", "sell_or_trade", "gift"].includes(sp.angebot) ? sp.angebot : null;
  const originalReturn = typeof back === "string" && RETURN_PATTERN.test(back) ? back : undefined;
  const [, upcoming, chosen, binders, estimatedValueCents] = await Promise.all([
    ensureEventsFresh(),
    getEvents(false, 30),
    getListingEvents(l.id),
    getMyBinders(),
    getOwnEstimatedValueCents(profile.nickname, l.id),
  ]);
  // Bereits gewählte Termine immer anzeigen, auch wenn sie nicht unter den nächsten acht sind
  const events = [...upcoming, ...chosen.filter((c) => !upcoming.some((u) => u.id === c.id)).map((c) => ({ ...c, timezone: null }))];
  const bring = bringSelection(chosen.map(e => e.id),sp.termin,events);
  const returnTo = bring.target ?? originalReturn;
  const tb = await getTranslations("Bring");
  const t = await getTranslations("Listing");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-2">
        {returnTo && <BackTarget href={returnTo} />}
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
          {t(l.status === "collection" ? "editorCollectionTitle" : "editTitle")}
        </h1>
        {l.title && <p className="break-words text-base text-cream/70">{l.title}</p>}
      </header>
      {bring.target && <p className="card" role="status">{bring.full ? tb("full") : tb("reviewHint")}</p>}
      {sp.terminfehler === "1" && <p className="error" role="alert">{tb("saveError")}</p>}
      {sp.wertfehler === "1" && <p className="error" role="alert">{t("estimatedValueSaveError")}</p>}
      {sp.kartenfehler === "1" && <p className="error" role="alert">{t("cardSelectionMissingError")}</p>}
      <ListingForm
        userId={profile.id}
        returnTo={returnTo}
        listingId={l.id}
        initial={{
          // Automatischer Titel wird nicht vorausgefüllt (zum Tauschen/Verkaufen braucht es einen echten)
          title: l.title_auto ? "" : l.title,
          description: l.description ?? "",
          tcg: l.tcg,
          kind: l.kind,
          offer: wantOffer ?? (l.status === "collection" ? (bring.target ? "trade" : "collection") : l.offer),
          quantity: String(l.quantity ?? 1),
          price: centsToInput(l.price_cents),
          negotiable: l.negotiable,
          condition: l.condition ?? "",
          card_language: l.card_language ?? "",
          variant: l.variant ?? "",
          grading: l.grading ?? "",
          city: l.city ?? "",
          handover_event: bring.target ? true : l.handover_event,
          handover_pickup: l.handover_pickup,
          handover_shipping: l.handover_shipping,
          photos: data.photos,
          events: bring.selected,
          card_code: cardCodeOf(l.card_ref, l.card_set),
          card_no: l.card_number ?? "",
          card_id: l.card_ref?.replace(/^tcgdex:/, "") ?? "",
          estimated_value: centsToInput(estimatedValueCents),
          binder: l.binder_id ?? "",
          bulk_set: l.kind === "bulk" ? (l.card_set ?? "") : "",
          bulk_count: l.bulk_count ? String(l.bulk_count) : "",
          bulk_holo: l.bulk_holo === true ? "with" : l.bulk_holo === false ? "without" : "",
        }}
        events={events}
        binders={binders}
        canScan={canUseScanner(profile)}
      />
    </div>
  );
}

/** Set-Kürzel fürs Formular: aus der gespeicherten Karte (Pokémon) oder dem gespeicherten Text */
function cardCodeOf(ref: string | null, set: string | null) {
  const setId = ref?.replace(/^tcgdex:/, "").replace(/-[^-]+$/, "");
  const known = setId ? SET_CODES.find((s) => s.id === setId) : SET_CODES.find((s) => s.name === set);
  return known?.code ?? set ?? "";
}
