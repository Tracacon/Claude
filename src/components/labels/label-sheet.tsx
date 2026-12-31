"use client";

import { InlineIcon } from "@/components/area-icons";
import { useFormatter, useTranslations } from "next-intl";
import QRCode from "qrcode";
import { useMemo, useState, useTransition } from "react";
import { FormError } from "@/components/form-error";
import { makeLabels } from "@/lib/actions/labels";
import { CUSTOM_LABEL, LABEL_FORMATS, type LabelFormat, type LabelItem } from "@/lib/labels-shared";

/** Höchstens so viele Etiketten in einem Druck (Schutz vor Tippfehlern bei der Anzahl) */
const MAX_LABELS = 1000;
const CUSTOM = "custom";

type Ready = { key: string; title: string; price: string | null; svg: string; url: string };

/** Ein Etikett: QR-Code links, daneben Titel und Preis. Maße in Millimetern, damit es gedruckt genau passt. */
function Label({ l, w, h, showTitle, sheet = false }: { l: Ready; w: number; h: number; showTitle: boolean; sheet?: boolean }) {
  const pad = h < 28 ? 1.5 : 2.5;
  // Auf dem Bogen mehr Abstand zur Seite: Drucker lassen am Blattrand einige Millimeter frei
  const padX = sheet ? 5 : pad;
  const qr = Math.min(h - pad * 2, w * 0.42);
  const small = h < 28 || w < 45;
  return (
    <div
      className="flex items-center overflow-hidden bg-white text-black outline outline-1 -outline-offset-1 outline-neutral-300 outline-dashed print:outline-none"
      style={{ width: `${w}mm`, height: `${h}mm`, padding: `${pad}mm ${padX}mm`, gap: `${small ? 1.5 : 2.5}mm`, breakInside: "avoid" }}
      data-testid="etikett"
      data-url={l.url}
    >
      <div className="shrink-0 [&>svg]:block [&>svg]:size-full" style={{ width: `${qr}mm`, height: `${qr}mm` }} dangerouslySetInnerHTML={{ __html: l.svg }} />
      <div className="flex min-w-0 flex-1 flex-col justify-center" style={{ height: `${qr}mm`, fontFamily: "Arial, Helvetica, sans-serif" }}>
        {showTitle && (
          <p className={l.price ? "line-clamp-2" : "line-clamp-3"} style={{ fontSize: small ? "6.5pt" : "8pt", lineHeight: 1.15, overflowWrap: "anywhere" }}>{l.title}</p>
        )}
        {l.price && <p className="font-bold" style={{ fontSize: small ? "10pt" : "13pt", lineHeight: 1.2 }}>{l.price}</p>}
        <p style={{ fontSize: "5pt", lineHeight: 1.2, letterSpacing: "0.08em" }}>TRACACON</p>
      </div>
    </div>
  );
}

/**
 * Etiketten-Seite: Inserate auswählen, Format wählen, Vorschau erstellen, drucken.
 * Gedruckt wird über den Druckdialog des Geräts (dort auch „Als PDF speichern“).
 */
export function LabelSheet({ items, origin }: { items: LabelItem[]; origin: string }) {
  const t = useTranslations("Labels");
  const format = useFormatter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [formatKey, setFormatKey] = useState(LABEL_FORMATS[0].key);
  const [custom, setCustom] = useState({ w: "50", h: "30" });
  const [showPrice, setShowPrice] = useState(true);
  const [showTitle, setShowTitle] = useState(true);
  const [perPiece, setPerPiece] = useState(true);
  const [startAt, setStartAt] = useState("1");
  const [ready, setReady] = useState<Ready[] | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const fmt: LabelFormat | null = useMemo(() => {
    if (formatKey !== CUSTOM) return LABEL_FORMATS.find((f) => f.key === formatKey) ?? LABEL_FORMATS[0];
    const w = Number(custom.w.replace(",", "."));
    const h = Number(custom.h.replace(",", "."));
    const ok = w >= CUSTOM_LABEL.minW && w <= CUSTOM_LABEL.maxW && h >= CUSTOM_LABEL.minH && h <= CUSTOM_LABEL.maxH;
    return ok ? { key: CUSTOM, type: "roll", w, h } : null;
  }, [formatKey, custom]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((i) => i.title.toLowerCase().includes(q)) : items;
  }, [items, query]);
  const count = useMemo(
    () => items.filter((i) => selected.has(i.id)).reduce((n, i) => n + (perPiece ? i.quantity : 1), 0),
    [items, selected, perPiece],
  );
  const change = (fn: () => void) => {
    fn();
    setReady(null);
    setError(undefined);
  };
  const toggle = (id: string) =>
    change(() => setSelected((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    }));
  const select = (ids: string[]) => change(() => setSelected(new Set(ids)));
  const money = (cents: number) => format.number(cents / 100, { style: "currency", currency: "EUR" });

  function prepare() {
    start(async () => {
      setError(undefined);
      const chosen = items.filter((i) => selected.has(i.id));
      const res = await makeLabels(chosen.map((i) => i.id));
      if (!res.labels) return setError(res.error ?? "generic");
      const codes = new Map(res.labels.map((l) => [l.id, l.code]));
      const out: Ready[] = [];
      for (const i of chosen) {
        const code = codes.get(i.id);
        if (!code) continue;
        const url = `${origin}/e/${code}`;
        const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 0 });
        const price = showPrice && i.price_cents !== null && i.offer !== "trade" && i.offer !== "gift" ? money(i.price_cents) : null;
        for (let n = 0; n < (perPiece ? i.quantity : 1); n++) out.push({ key: `${i.id}-${n}`, title: i.title, price, svg, url });
      }
      setReady(out);
    });
  }

  // Bogen: leere Felder am Anfang, damit angebrochene Bögen weiter benutzt werden können
  const skip = fmt?.type === "sheet" ? Math.min(Math.max((Number.parseInt(startAt, 10) || 1) - 1, 0), fmt.cols * fmt.rows - 1) : 0;
  const pages: (Ready | null)[][] = [];
  if (ready && fmt?.type === "sheet") {
    const cells: (Ready | null)[] = [...Array<null>(skip).fill(null), ...ready];
    const per = fmt.cols * fmt.rows;
    for (let i = 0; i < cells.length; i += per) pages.push(cells.slice(i, i + per));
  }
  const tooMany = count > MAX_LABELS;

  return (
    <div className="space-y-5">
      {/* Beim Drucken: Seitenmaß des Etiketts, kein Rand, nichts außer den Etiketten */}
      {fmt && (
        <style>{`@media print {
  @page { size: ${fmt.type === "sheet" ? "210mm 297mm" : `${fmt.w}mm ${fmt.h}mm`}; margin: 0; }
  body { display: block !important; }
  main { max-width: none !important; margin: 0 !important; padding: 0 !important; }
}`}</style>
      )}

      <section className="card space-y-3 print:hidden" aria-labelledby="etiketten-auswahl">
        <h2 id="etiketten-auswahl" className="text-xl font-bold">1. {t("pickTitle")}</h2>
        <input type="search" className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <button type="button" className="link" onClick={() => select(shown.map((i) => i.id))}>{t("selectAll")}</button>
          <button type="button" className="link" onClick={() => select(shown.filter((i) => !i.code).map((i) => i.id))}>{t("selectNew")}</button>
          <button type="button" className="link" onClick={() => select([])}>{t("selectNone")}</button>
        </div>
        <ul className="max-h-96 divide-y-2 divide-ink/40 overflow-y-auto rounded-xl border-2 border-ink">
          {shown.map((i) => (
            <li key={i.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 has-[:checked]:bg-brand/15">
                <input type="checkbox" className="size-5 shrink-0 accent-[var(--color-brand)]" checked={selected.has(i.id)} onChange={() => toggle(i.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{i.title}</span>
                  <span className="block text-xs text-cream/65">
                    {[i.price_cents !== null ? money(i.price_cents) : null, i.quantity > 1 ? t("pieces", { count: i.quantity }) : null, i.code ? t("hasLabel") : t("noLabel")].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="px-3 py-4 text-sm text-cream/70">{t("noMatch")}</li>}
        </ul>
      </section>

      <section className="card space-y-3 print:hidden" aria-labelledby="etiketten-format">
        <h2 id="etiketten-format" className="text-xl font-bold">2. {t("formatTitle")}</h2>
        <label className="block">
          <span className="label">{t("format")}</span>
          <select className="input" value={formatKey} onChange={(e) => change(() => setFormatKey(e.target.value))}>
            <optgroup label={t("groupSheet")}>
              {LABEL_FORMATS.filter((f) => f.type === "sheet").map((f) => <option key={f.key} value={f.key}>{t(`format_${f.key}`)}</option>)}
            </optgroup>
            <optgroup label={t("groupRoll")}>
              {LABEL_FORMATS.filter((f) => f.type === "roll").map((f) => <option key={f.key} value={f.key}>{t(`format_${f.key}`)}</option>)}
              <option value={CUSTOM}>{t("format_custom")}</option>
            </optgroup>
          </select>
        </label>
        {formatKey === CUSTOM && (
          <div className="flex gap-3">
            <label className="block flex-1">
              <span className="label">{t("customWidth")}</span>
              <input className="input" inputMode="decimal" value={custom.w} onChange={(e) => change(() => setCustom((c) => ({ ...c, w: e.target.value })))} />
            </label>
            <label className="block flex-1">
              <span className="label">{t("customHeight")}</span>
              <input className="input" inputMode="decimal" value={custom.h} onChange={(e) => change(() => setCustom((c) => ({ ...c, h: e.target.value })))} />
            </label>
          </div>
        )}
        {!fmt && <p className="error">{t("customInvalid", CUSTOM_LABEL)}</p>}
        {fmt?.type === "sheet" && (
          <label className="block">
            <span className="label">{t("startAt")}</span>
            <input className="input" inputMode="numeric" value={startAt} onChange={(e) => change(() => setStartAt(e.target.value))} />
            <span className="hint block">{t("startAtHint", { count: fmt.cols * fmt.rows })}</span>
          </label>
        )}
        <div className="space-y-2 text-[15px]">
          {([
            ["showPrice", showPrice, setShowPrice],
            ["showTitle", showTitle, setShowTitle],
            ["perPiece", perPiece, setPerPiece],
          ] as const).map(([k, v, set]) => (
            <label key={k} className="flex cursor-pointer items-center gap-2.5">
              <input type="checkbox" className="size-5 accent-[var(--color-brand)]" checked={v} onChange={(e) => change(() => set(e.target.checked))} />
              {t(k)}
            </label>
          ))}
        </div>
      </section>

      <section className="card space-y-3 print:hidden" aria-labelledby="etiketten-druck">
        <h2 id="etiketten-druck" className="text-xl font-bold">3. {t("printTitle")}</h2>
        <p className="text-sm text-cream/80" role="status">{t("count", { count })}</p>
        {tooMany && <p className="error">{t("tooMany", { max: MAX_LABELS })}</p>}
        <FormError code={error ? `labels_${error}` : undefined} />
        {!ready ? (
          <button type="button" className="btn-primary w-full" disabled={pending || count === 0 || tooMany || !fmt} onClick={prepare}>
            {pending ? t("preparing") : t("prepare")}
          </button>
        ) : (
          <>
            <button type="button" className="btn-primary w-full" onClick={() => window.print()}><InlineIcon name="printer" /> {t("print")}</button>
            <ul className="list-disc space-y-1 pl-5 text-sm text-cream/80">
              <li>{t("printHint1")}</li>
              <li>{t("printHint2")}</li>
              <li>{t("printHint3")}</li>
            </ul>
          </>
        )}
      </section>

      {ready && fmt && (
        <section aria-label={t("preview")}>
          <h2 className="mb-2 text-xl font-bold print:hidden">{t("preview")}</h2>
          <div className="overflow-x-auto rounded-xl border-2 border-ink bg-neutral-200 p-3 print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0" data-testid="etiketten-vorschau">
            {fmt.type === "sheet" ? (
              <div className="space-y-3 print:space-y-0">
                {pages.map((cells, p) => (
                  <div
                    key={p}
                    className="grid content-start overflow-hidden bg-white pb-[4mm] print:h-[296.5mm] print:pb-0"
                    style={{
                      width: "210mm", paddingTop: `${fmt.top}mm`, paddingLeft: `${fmt.left}mm`,
                      gridTemplateColumns: `repeat(${fmt.cols}, ${fmt.w}mm)`, gridAutoRows: `${fmt.h}mm`,
                      breakAfter: p < pages.length - 1 ? "page" : "auto",
                    }}
                  >
                    {cells.map((l, i) => (l ? <Label key={l.key} l={l} w={fmt.w} h={fmt.h} showTitle={showTitle} sheet /> : <div key={`leer-${i}`} />))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 print:block">
                {ready.map((l, i) => (
                  <div key={l.key} style={{ breakAfter: i < ready.length - 1 ? "page" : "auto" }}>
                    <Label l={l} w={fmt.w} h={fmt.h} showTitle={showTitle} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
