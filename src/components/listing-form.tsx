"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { readDraft, useFormDraft } from "@/lib/form-draft";
import { useReturn } from "@/lib/use-return";
import { SET_CODES } from "@/lib/set-codes";
import { CardCodeFields } from "@/components/card-code-fields";
import { FormError } from "@/components/form-error";
import { ProgressButton } from "@/components/motion/progress-button";
import { PhotoUploader } from "@/components/photo-uploader";
import { MarkButtons, type MarkOption } from "@/components/quick-mark-panel";
import { Link } from "@/i18n/navigation";
import { createListing, updateListing, type ListingFormState } from "@/lib/actions/listings";
import { isMarketOffer } from "@/lib/validation";
import { eventDay } from "@/lib/event-format";
import {
  BULK_MAX,
  CARD_LANGUAGES,
  VARIANTS,
  COLLECTION_CHOICE,
  CONDITIONS,
  KINDS,
  KINDS_WITH_CARD,
  MAX_QUANTITY,
  TCGS,
  TCGS_WITH_CARD_LOOKUP,
  offerHasPrice,
} from "@/lib/marketplace";

export type ListingFormValues = {
  title: string;
  description: string;
  tcg: string;
  kind: string;
  /** Angebot oder "collection" (nur Sammlung) */
  offer: string;
  quantity: string;
  price: string;
  negotiable: boolean;
  condition: string;
  card_language: string;
  variant?: string;
  grading: string;
  city: string;
  handover_event: boolean;
  handover_pickup: boolean;
  handover_shipping: boolean;
  photos: string[];
  events: string[];
  card_code: string;
  card_no: string;
  /** Gespeicherte Karten-ID (z. B. "xyp-XY123"), um bei mehreren Treffern genau vorauszuwählen */
  card_id?: string;
  /** Eigener privater Schätzwert pro Stück in Euro (leer = automatischer Cardmarket-Richtwert) */
  estimated_value?: string;
  /** Binder-ID oder "" (ohne Binder) */
  binder: string;
  /** Gewünschtes Fach im Binder ("" = nächstes freies) */
  pocket?: string;
  /** Bulk: Set-Name, ungefähre Anzahl Karten, "with" / "without" / "" (Holos) */
  bulk_set?: string;
  bulk_count?: string;
  bulk_holo?: string;
};

export type BinderOption = { id: string; name: string };

export type EventOption = { id: string; name: string; starts_at: string; ends_at: string; timezone: string | null; city: string | null };


/** Zeile in einer Gruppe: Symbol, Bezeichnung, Inhalt rechts (wie Instagram-Einstellungen) */
function Row({ label, htmlFor, children, error }: { label: ReactNode; htmlFor?: string; children: ReactNode; error?: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="grid gap-1.5 min-[400px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] min-[400px]:items-center min-[400px]:gap-4">
        <label htmlFor={htmlFor} className="text-sm font-bold text-cream/85">{label}</label>
        <div className="flex min-w-0 items-center">{children}</div>
      </div>
      {error}
    </div>
  );
}

/** Aufklappbarer Bereich mit Zusammenfassung rechts */
function Fold({ title, summary, open, children }: { title: string; summary?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 hover:bg-tint/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
        <span className="flex-1 font-medium">{title}</span>
        {summary && <span className="max-w-[45%] truncate text-sm text-cream/60">{summary}</span>}
        <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-cream/50 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="space-y-4 px-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

const group = "divide-y divide-line rounded-2xl border border-line bg-night-2";
const inlineSelect = "input min-h-11 w-full min-w-0 cursor-pointer appearance-auto bg-night text-base";
const heading = "px-1 text-base font-extrabold text-cream";

/**
 * Karte einpflegen bzw. Inserat anlegen: klar getrennte Bereiche für Kartendaten,
 * Sammlung und Angebot. Die Speicherleiste bleibt erreichbar.
 * Alle Feldnamen sind unverändert (Server-Aktionen createListing/updateListing).
 */
export function ListingForm({
  userId,
  listingId,
  initial,
  events = [],
  binders = [],
  returnTo,
  canScan = false,
}: {
  userId: string;
  listingId?: string;
  initial: ListingFormValues;
  /** Kommende Termine zum Ankreuzen */
  events?: EventOption[];
  /** Eigene Binder zur Auswahl */
  binders?: BinderOption[];
  /** Nach dem Speichern bzw. Abbrechen hierhin (z. B. zurück zum Binder) */
  returnTo?: string;
  /** Kartenscanner anzeigen (alle Mitglieder, außer der Notschalter ist an) */
  canScan?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("Listing");
  const tTcg = useTranslations("Tcg");
  const tKind = useTranslations("Kind");
  const tCond = useTranslations("Condition");
  const tLang = useTranslations("CardLanguage");
  const tVariant = useTranslations("Variant");
  const tErr = useTranslations("Errors");
  const [state, action, pending] = useActionState<ListingFormState, FormData>(listingId ? updateListing : createListing, {});
  const [uploading, setUploading] = useState(false);
  // Gespeichert: zur Zielseite (zurück, falls man von dort kam)
  const goTo = useReturn();
  useEffect(() => {
    if (state.done) goTo(state.done);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  // Nach einem Fehler die eingegebenen Werte behalten
  // Neues Inserat: Angefangenes nach Zurück oder Neuladen wieder einsetzen (nur bei gleichem Einstieg, z. B. demselben Binder)
  const draftKey = listingId ? null : `inserat:${userId}:${JSON.stringify(initial)}`;
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const v = state.values ?? draft ?? undefined;
  const val = (k: keyof ListingFormValues) => (v ? v[k] ?? "" : String(initial[k] ?? ""));
  const chosenEvents = v ? (v.events ?? "").split(",").filter(Boolean) : initial.events;
  const checked = (k: keyof ListingFormValues) => (v ? v[k] === "on" : Boolean(initial[k]));
  const [offer, setOffer] = useState(val("offer") || "sell");
  const [kind, setKind] = useState(val("kind") || "single");
  const [tcg, setTcg] = useState(val("tcg"));
  const [quantity, setQuantity] = useState(Number(val("quantity") || "1") || 1);
  const inCollection = offer === COLLECTION_CHOICE;
  // Eigene Fotos sind freiwillig. Tausch und Verkauf: Titel (oder erkannte Karte) und Spiel Pflicht.
  // Einzelkarten: Zustand immer Pflicht.
  const forMarket = isMarketOffer(offer);
  const isCard = KINDS_WITH_CARD.includes(kind);
  const conditionRequired = kind === "single";
  const isBulk = kind === "bulk";
  const [bulkHolo, setBulkHolo] = useState(val("bulk_holo"));
  const photos = v?.photos ? (JSON.parse(v.photos || "[]") as string[]) : initial.photos;
  const e = state.errors ?? {};
  // React setzt Formulare nach jeder Aktion zurück. Ein neuer Schlüssel baut das Formular
  // mit den zuletzt eingegebenen Werten neu auf, sodass auch Auswahllisten erhalten bleiben.
  const formKey = v ? JSON.stringify(v) : "initial";
  const discardDraft = useFormDraft(draftKey, formRef, formKey, Boolean(state.done));
  function fill(values: Record<string, string> | null) {
    setDraft(values);
    setOffer((values ? values.offer : initial.offer) || "sell");
    setKind((values ? values.kind : initial.kind) || "single");
    setTcg((values ? values.tcg : initial.tcg) ?? "");
    setQuantity(Number(values ? values.quantity : initial.quantity) || 1);
    setBulkHolo((values ? values.bulk_holo : initial.bulk_holo) ?? "");
  }
  useEffect(() => {
    if (!draftKey) return;
    const id = window.setTimeout(() => {
      const saved = readDraft<Record<string, string>>(draftKey);
      if (saved && typeof saved === "object") fill(saved);
    }, 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur beim Öffnen
  }, [draftKey]);

  const optional = <span className="ml-1 text-xs font-normal text-cream/50">({t("optional")})</span>;
  const detailsSummary = [
    val("variant") && tVariant(val("variant") as never),
    val("grading"),
  ]
    .filter(Boolean)
    .join(" · ");
  const handoverSummary = [
    val("city"),
    checked("handover_event") && t("handoverEvent"),
    checked("handover_pickup") && t("handoverPickup"),
    checked("handover_shipping") && t("handoverShipping"),
  ]
    .filter(Boolean)
    .join(" · ");

  const photoFields = (
    <>
      <PhotoUploader
        key={photos.join(",")}
        userId={userId}
        initial={photos}
        requireBothSides={false}
        cropCards={isCard}
        onPendingChange={setUploading}
      />
      <p className="text-sm text-cream/65">{t("photosHint")}</p>
      <FormError code={e.photos} />
    </>
  );

  return (
    <form key={formKey} ref={formRef} action={action} className="min-w-0 space-y-6 pb-32" noValidate>
      {listingId && <input type="hidden" name="id" value={listingId} />}
      {returnTo && <input type="hidden" name="return_to" value={returnTo} />}

      {draft && !state.values && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-night-2 px-4 py-2 text-sm">
          <span>{t("draftRestored")}</span>
          <button type="button" className="link min-h-11 font-semibold" onClick={() => { discardDraft(); fill(null); }}>{t("draftRestart")}</button>
        </div>
      )}

      {!listingId && (
        <section className="space-y-2" aria-labelledby="listing-photos-heading">
          <h2 id="listing-photos-heading" className={heading}>{t("photos")}</h2>
          {photoFields}
        </section>
      )}

      <section aria-labelledby="listing-title-heading" className="space-y-2">
        <h2 className={heading} id="listing-title-heading">{t("editorTitleDescription")}</h2>
        <div className={group}>
        <div className="px-4 py-3">
          <label htmlFor="title" className="label">{t("title")}</label>
          <input
            id="title"
            name="title"
            maxLength={100}
            defaultValue={val("title")}
            placeholder={isBulk ? t("bulkTitlePlaceholder") : forMarket ? t("titlePlaceholder") : t("titlePlaceholderOptional")}
            className="input min-h-11 text-base font-semibold placeholder:font-normal"
            aria-describedby="title-hint"
          />
          <p id="title-hint" className="mt-1.5 text-sm text-cream/65">{isBulk ? t("bulkTitleHint") : forMarket ? t("titleHint") : t("titleHintOptional")}</p>
          <FormError code={e.title} />
        </div>
        <div className="px-4 py-3">
          <label htmlFor="description" className="label">{t("description")}</label>
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={2000}
            defaultValue={val("description")}
            placeholder={t("descriptionPlaceholder")}
            className="input min-h-24 resize-y text-base"
          />
          <FormError code={e.description} />
        </div>
        </div>
      </section>

      <section aria-labelledby="listing-card-heading" className="space-y-2">
        <h2 id="listing-card-heading" className={heading}>{t("editorCardData")}</h2>
        <div className={group}>
        <Row label={<>{t("tcg")}{!forMarket && optional}</>} htmlFor="tcg" error={<FormError code={e.tcg} />}>
          <select id="tcg" name="tcg" required={forMarket} value={tcg} onChange={(ev) => setTcg(ev.target.value)} className={inlineSelect}>
            <option value="">{t("choose")}</option>
            {TCGS.map((x) => <option key={x} value={x}>{tTcg(x)}</option>)}
          </select>
        </Row>
        <Row label={t("kind")} htmlFor="kind">
          <select id="kind" name="kind" value={kind} onChange={(ev) => setKind(ev.target.value)} className={inlineSelect}>
            {KINDS.map((x) => <option key={x} value={x}>{tKind(x)}</option>)}
          </select>
        </Row>
        {isBulk && (
          <div className="space-y-4 px-4 py-3">
            <p className="text-xs text-cream/60">{t("bulkHint")}</p>
            <div>
              <label htmlFor="bulk_set" className="label">{t("bulkSet")}{optional}</label>
              <input
                id="bulk_set"
                name="bulk_set"
                maxLength={100}
                list={tcg === "pokemon" ? "bulk-sets" : undefined}
                defaultValue={val("bulk_set")}
                placeholder={t("bulkSetPlaceholder")}
                className="input"
              />
              {tcg === "pokemon" && (
                <datalist id="bulk-sets">
                  {[...SET_CODES].reverse().map((x) => <option key={x.id} value={x.name}>{x.code}</option>)}
                </datalist>
              )}
              <FormError code={e.bulk_set} />
            </div>
            <div>
              <label htmlFor="bulk_count" className="label">{t("bulkCount")}</label>
              <div className="flex items-center gap-2">
                <span className="text-cream/70" aria-hidden>{t("bulkApprox")}</span>
                <input
                  id="bulk_count"
                  name="bulk_count"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={BULK_MAX}
                  required
                  defaultValue={val("bulk_count")}
                  placeholder="100"
                  className="input w-32"
                  aria-invalid={Boolean(e.bulk_count)}
                />
                <span className="text-cream/70" aria-hidden>{t("bulkCards")}</span>
              </div>
              <FormError code={e.bulk_count} />
            </div>
            <fieldset>
              <legend className="label">{t("bulkHolo")}{optional}</legend>
              <input type="hidden" name="bulk_holo" value={bulkHolo} />
              <div className="flex flex-wrap gap-2">
                {(["with", "without"] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={bulkHolo === h}
                    onClick={() => setBulkHolo(bulkHolo === h ? "" : h)}
                    className={`min-h-11 rounded-full border-2 px-4 text-sm font-bold ${bulkHolo === h ? "border-ink bg-brand text-on-brand" : "border-line text-cream/80"}`}
                  >
                    {t(h === "with" ? "bulkHoloWith" : "bulkHoloWithout")}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        )}
        {KINDS_WITH_CARD.includes(kind) && (
          <div className="grid gap-4 px-4 py-3 sm:grid-cols-2">
            <CardCodeFields
              initialCode={val("card_code")}
              initialNumber={val("card_no")}
              initialCardId={val("card_id") || undefined}
              lookup={TCGS_WITH_CARD_LOOKUP.includes(tcg)}
              canScan={canScan}
            />
            {e.card_code && (
              <div className="sm:col-span-2">
                <FormError code={e.card_code} />
              </div>
            )}
            <div className="space-y-1.5 border-t border-line/60 pt-3 sm:col-span-2">
              <input type="hidden" name="estimated_value_field" value="1" />
              <input type="hidden" name="estimated_value_initial" value={initial.estimated_value ?? ""} />
              <label htmlFor="estimated_value" className="label">
                {t("estimatedValue")}{optional}
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-line bg-night px-3">
                <span className="font-bold text-brand-ink" aria-hidden>€</span>
                <input
                  id="estimated_value"
                  name="estimated_value"
                  inputMode="decimal"
                  defaultValue={val("estimated_value")}
                  placeholder={t("estimatedValuePlaceholder")}
                  aria-describedby="estimated-value-hint"
                  aria-invalid={Boolean(e.estimated_value)}
                  className="min-h-11 w-full bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-cream/40"
                />
              </div>
              <p id="estimated-value-hint" className="text-sm text-cream/65">{t("estimatedValueHint")}</p>
              <FormError code={e.estimated_value} />
            </div>
          </div>
        )}
        <Row
          label={<>{t("condition")}{!conditionRequired && optional}</>}
          htmlFor="condition"
          error={<FormError code={e.condition} />}
        >
          <select
            id="condition"
            name="condition"
            required={conditionRequired}
            defaultValue={val("condition")}
            className={inlineSelect}
            aria-invalid={Boolean(e.condition)}
          >
            <option value="">{conditionRequired ? t("choose") : t("conditionNone")}</option>
            {CONDITIONS.map((x) => <option key={x} value={x}>{tCond(x)}</option>)}
          </select>
        </Row>
        <Row label={<>{t("cardLanguage")}{optional}</>} htmlFor="card_language">
          <select id="card_language" name="card_language" defaultValue={val("card_language")} className={inlineSelect}>
            <option value="">{t("languageNone")}</option>
            {CARD_LANGUAGES.map((x) => <option key={x} value={x}>{tLang(x)}</option>)}
          </select>
        </Row>
        </div>
      </section>

      <section aria-labelledby="listing-collection-heading" className="space-y-2">
        <h2 id="listing-collection-heading" className={heading}>{t("editorStorage")}</h2>
        <div className={group}>
        {isBulk ? (
          <input type="hidden" name="quantity" value="1" />
        ) : (
        <Row label={t("quantity")} htmlFor="quantity" error={<FormError code={e.quantity} />}>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} className="grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-night text-lg hover:border-brand disabled:opacity-40" aria-label={t("editorLess")}>−</button>
            <input
              id="quantity"
              name="quantity"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_QUANTITY}
              value={quantity}
              onChange={(ev) => setQuantity(Math.min(MAX_QUANTITY, Math.max(1, Number(ev.target.value) || 1)))}
              className="input min-h-11 w-20 text-center text-base font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            />
            <button type="button" onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))} disabled={quantity >= MAX_QUANTITY} className="grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-night text-lg hover:border-brand disabled:opacity-40" aria-label={t("editorMore")}>+</button>
          </div>
        </Row>
        )}
        <Row label={t("binder")} htmlFor="binder">
          <input type="hidden" name="binder_field" value="1" />
          <input type="hidden" name="pocket" value={initial.pocket ?? ""} />
          <select id="binder" name="binder" defaultValue={val("binder")} className={inlineSelect}>
            <option value="">{t("binderNone")}</option>
            {binders.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Row>
        {e.binder && <div className="px-4 py-3"><FormError code={e.binder} /></div>}
        {binders.length === 0 && <p className="px-4 py-3 text-sm text-cream/65">{t("binderHintNone")}</p>}
        </div>
      </section>

      {/* Angebot */}
      <fieldset className="min-w-0 space-y-3">
        <legend className={heading}>{t("offer")}</legend>
        <MarkButtons name="offer" value={offer as MarkOption} onPick={(o) => setOffer(o)} />
        <p className="px-1 text-sm text-cream/70">{inCollection ? t("offerCollectionHint") : t("offerMarketHint")}</p>

        {offerHasPrice(offer) ? (
          <div className="rounded-2xl border border-line bg-night-2 p-4">
            <label htmlFor="price" className="label">{t("price")}</label>
            <div className="flex items-center gap-3 rounded-xl border border-line bg-night px-3 focus-within:ring-2 focus-within:ring-brand">
            <span className="text-2xl font-black text-brand-ink" aria-hidden>€</span>
            <input
              id="price"
              name="price"
              inputMode="decimal"
              placeholder={t("priceHint")}
              defaultValue={val("price")}
              className="min-h-11 min-w-0 flex-1 bg-transparent py-2 text-base font-bold outline-none placeholder:font-normal placeholder:text-cream/50" aria-invalid={Boolean(e.price)}
            />
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" name="negotiable" defaultChecked={checked("negotiable")} className="size-5 accent-brand" />
              {t("negotiable")}
            </label>
          </div>
        ) : (
          <input type="hidden" name="price" value="" />
        )}
        <FormError code={e.price} />
      </fieldset>

      {listingId && (
        <section className={group} aria-label={t("photos")}>
          <Fold title={t("photos")} summary={t("editorPhotoCount", { count: photos.length })} open={Boolean(e.photos) || undefined}>
            {photoFields}
          </Fold>
        </section>
      )}

      {/* Weitere Angaben zum Aufklappen */}
      <section className={group}>
        <Fold title={t(isCard ? "editorVariantDetails" : "grading")} summary={detailsSummary || t("optional")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {KINDS_WITH_CARD.includes(kind) && (
              <div>
                <label htmlFor="variant" className="label">{t("variant")}</label>
                <select id="variant" name="variant" defaultValue={val("variant")} className="input">
                  <option value="">{t("variantNone")}</option>
                  {VARIANTS.map((x) => <option key={x} value={x}>{tVariant(x)}</option>)}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="grading" className="label">{t("grading")}</label>
              <input id="grading" name="grading" maxLength={40} placeholder={t("gradingHint")} defaultValue={val("grading")} className="input" />
            </div>
          </div>
        </Fold>

        {/* Ort und Übergabe: nur im Marktplatz nötig (Felder bleiben für die Sammlung erhalten) */}
        <div className={inCollection ? "hidden" : ""}>
          <Fold title={t("handoverTitle")} summary={handoverSummary} open={Boolean(e.handover)}>
            <div>
              <label htmlFor="city" className="label">{t("city")}</label>
              <input id="city" name="city" maxLength={80} autoComplete="address-level2" defaultValue={val("city")} className="input" />
            </div>
            <fieldset>
              <legend className="label">{t("handover")}</legend>
              <div className="flex flex-wrap gap-2">
                {(["handover_event", "handover_pickup", "handover_shipping"] as const).map((k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/10 has-[:checked]:text-brand-ink">
                    <input type="checkbox" name={k} defaultChecked={checked(k)} className="size-4 accent-brand" />
                    {t(k === "handover_event" ? "handoverEvent" : k === "handover_pickup" ? "handoverPickup" : "handoverShipping")}
                  </label>
                ))}
              </div>
              <FormError code={e.handover} />
            </fieldset>
          </Fold>
        </div>

        {events.length > 0 && !inCollection && (
          <Fold title={t("bringTo")}
            summary={chosenEvents.length > 0 ? t("bringToCount", { count: chosenEvents.length }) : t("optional")}
            open={chosenEvents.length > 0}
          >
            <input type="hidden" name="events_field" value="1" />
            <p className="text-xs text-cream/60">{t("bringToHint")}</p>
            <div className="space-y-2">
              {events.map((ev) => (
                <label key={ev.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                  <input type="checkbox" name="events" value={ev.id} defaultChecked={chosenEvents.includes(ev.id)} className="size-5 shrink-0 accent-brand" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{ev.name}</span>
                    <span className="block text-xs text-cream/60">
                      {eventDay(ev, locale)}{ev.city ? ` · ${ev.city}` : ""}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </Fold>
        )}
      </section>

      {/* Fester Knopf unten (über der unteren Leiste) */}
      <div className="fixed inset-x-0 bottom-[var(--bottom-nav)] z-20 border-t border-line bg-night/95 px-4 py-3 backdrop-blur md:bottom-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-2xl space-y-1">
          <FormError code={e._form} />
          {uploading && <p className="text-sm text-cream/70">{tErr("photos_pending")}</p>}
          <div className="flex items-center gap-2 sm:gap-3">
            <Link href={returnTo ?? (listingId ? `/marktplatz/${listingId}` : inCollection ? "/profil" : "/marktplatz")} onClick={discardDraft} className="btn-ghost min-h-11 shrink-0">
              {t("cancel")}
            </Link>
            <ProgressButton className="flex-1" busy={pending} disabled={uploading} busyLabel={t("saving")}
              label={listingId ? t("saveEdit") : inCollection ? t("saveCollection") : t("save")} />
          </div>
        </div>
      </div>
    </form>
  );
}
