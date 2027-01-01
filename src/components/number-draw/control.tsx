"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import {
  activeDraw, COLOR_KEYS, DRAW_COLORS, countOpenTickets, drawNumber, finishDraw, isDrawColor, MAX_NUMBER, MAX_PRIZE_COUNT, overlaps, poolSize, prizeLeft,
  rangeUsed, redrawAbsent, selectDrawRound, totalPrizes, validPrize, validRange, type DrawColor, type DrawSetup,
} from "@/lib/number-draw";
import { updateDrawSetup, useDrawSetup } from "./store";

const whole = (form: FormData, key: string) => {
  const text = String(form.get(key) ?? "").trim();
  return /^\d{1,6}$/.test(text) ? Number(text) : NaN;
};

function Swatch({ color }: { color: DrawColor }) {
  return <span aria-hidden className="inline-block size-5 shrink-0 rounded border-2 border-ink align-[-0.2em]" style={{ background: DRAW_COLORS[color].background }} />;
}

export function NumberDrawControl() {
  const t = useTranslations("NumberDraw");
  const setup = useDrawSetup();
  const [failed, setFailed] = useState(false);
  const [rangeError, setRangeError] = useState<"rangeInvalid" | "rangeOverlap" | null>(null);
  const [prizeError, setPrizeError] = useState(false);
  const [askReset, setAskReset] = useState(false);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  if (!setup) return <div className="card min-h-40" aria-busy="true" />;

  const save = (change: (s: DrawSetup) => DrawSetup) => {
    const ok = updateDrawSetup(change);
    setFailed(!ok);
    setCopied(null);
    return ok;
  };

  function addRange(event: FormEvent<HTMLFormElement>, current: DrawSetup) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const color = form.get("color"), from = whole(form, "from"), to = whole(form, "to");
    if (!isDrawColor(color) || !validRange(from, to)) return setRangeError("rangeInvalid");
    if (overlaps(current.ranges, { color, from, to })) return setRangeError("rangeOverlap");
    setRangeError(null);
    const range = { id: crypto.randomUUID(), color, from, to };
    if (save((s) => (overlaps(s.ranges, range) ? s : { ...s, ranges: [...s.ranges, range] }))) element.reset();
  }

  function addPrize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const name = String(form.get("name") ?? "").trim(), count = whole(form, "count");
    setPrizeError(!validPrize(name, count));
    if (validPrize(name, count) && save((s) => ({ ...s, prizes: [...s.prizes, { id: crypto.randomUUID(), name, count }] }))) element.reset();
  }

  async function copyList(s: DrawSetup) {
    const text = s.draws.map((d) => `${t(`colors.${d.color}`)}\t${d.number}\t${s.prizes.find((p) => p.id === d.prizeId)?.name}\t${label[d.status]}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  const label = { called: t("statusCalled"), claimed: t("claimed"), absent: t("statusAbsent") };
  const size = poolSize(setup), total = totalPrizes(setup), active = activeDraw(setup);
  const activePrize = active && setup.prizes.find((p) => p.id === active.prizeId);
  const remaining = setup.prizes.filter((p) => prizeLeft(setup, p) > 0);
  const roundColors = COLOR_KEYS.filter((color) => setup.roundColor === color || setup.ranges.some((r) => r.color === color));
  const openCount = countOpenTickets(setup);
  const canRedraw = !!active && countOpenTickets(setup, active.color) > 0;
  const empty = size > 0 && !openCount;

  return (
    <div className="tc-number-controls-grid">
      {failed && <p role="alert" className="card error lg:col-span-2">{t("storageFailed")}</p>}

      <section className="card space-y-3" aria-labelledby="nd-numbers">
        <h2 id="nd-numbers" className="text-2xl font-bold">{t("numbers")}</h2>
        {setup.ranges.length > 0 && (
          <ul className="divide-y divide-line">
            {setup.ranges.map((r) => {
              const name = t("range", { color: t(`colors.${r.color}`), from: String(r.from), to: String(r.to) });
              return (
                <li key={r.id} className="flex items-center gap-3 py-2">
                  <Swatch color={r.color} />
                  <span className="min-w-0 flex-1 font-semibold tabular-nums">{name}</span>
                  {!rangeUsed(setup, r) && (
                    <button type="button" className="link min-h-11 shrink-0 text-sm" aria-label={t("removePrize", { name })}
                      onClick={() => save((s) => rangeUsed(s, r) ? s : { ...s, ranges: s.ranges.filter((x) => x.id !== r.id) })}>
                      {t("remove")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <form onSubmit={(event) => addRange(event, setup)} noValidate className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end">
          <label className="col-span-2 sm:col-span-1"><span className="label">{t("color")}</span>
            <select name="color" defaultValue="" className="input">
              <option value="" disabled>{t("colorChoose")}</option>
              {COLOR_KEYS.map((key) => <option key={key} value={key}>{t(`colors.${key}`)}</option>)}
            </select></label>
          <label><span className="label">{t("from")}</span>
            <input name="from" type="number" inputMode="numeric" min={1} max={MAX_NUMBER} defaultValue={1} className="input" /></label>
          <label><span className="label">{t("to")}</span>
            <input name="to" type="number" inputMode="numeric" min={1} max={MAX_NUMBER} className="input" /></label>
          <button type="submit" className="btn-ghost col-span-2 min-h-11 sm:col-span-1">{t("addRange")}</button>
        </form>
        {rangeError && <p role="alert" className="error">{t(rangeError)}</p>}
        <p role="status" className="font-bold">{size ? t("rangeSaved", { count: size }) : t("rangeMissing")}</p>
        <p className="text-sm text-cream/75">{t("rangeHint")}</p>
      </section>

      <section className="card space-y-3" aria-labelledby="nd-prizes">
        <h2 id="nd-prizes" className="text-2xl font-bold">{t("prizes")}</h2>
        {setup.prizes.length ? (
          <ul className="divide-y divide-line">
            {setup.prizes.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{p.count} × {p.name}</span>
                {!setup.draws.some((d) => d.prizeId === p.id) && (
                  <button type="button" className="link min-h-11 shrink-0 text-sm" aria-label={t("removePrize", { name: p.name })}
                    onClick={() => save((s) => s.draws.some((d) => d.prizeId === p.id) ? s : { ...s, prizes: s.prizes.filter((x) => x.id !== p.id) })}>
                    {t("remove")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="text-cream/80">{t("noPrizes")}</p>}
        <form onSubmit={addPrize} noValidate className="grid gap-3 sm:grid-cols-[1fr_7rem_auto] sm:items-end">
          <label><span className="label">{t("prizeName")}</span><input name="name" maxLength={90} className="input" /></label>
          <label><span className="label">{t("prizeCount")}</span>
            <input name="count" type="number" inputMode="numeric" min={1} max={MAX_PRIZE_COUNT} defaultValue={1} className="input" /></label>
          <button type="submit" className="btn-ghost min-h-11">{t("addPrize")}</button>
        </form>
        {prizeError && <p role="alert" className="error">{t("prizeInvalid")}</p>}
        {total > 0 && <p className="font-bold">{t("total", { count: total })}</p>}
        {size > 0 && total > size && <p role="alert" className="error">{t("tooFew")}</p>}
      </section>

      <section className="tc-number-draw-control card space-y-3" aria-labelledby="nd-draw">
        <h2 id="nd-draw" className="text-2xl font-bold">{t("drawTitle")}</h2>
        <div className="space-y-2 rounded-xl border border-line p-3">
          <label className="block"><span className="label">{t("roundColor")}</span>
            <select className="input" value={setup.roundColor ?? ""} disabled={!!active}
              onChange={(event) => { const selected = event.target.value; save((s) => selectDrawRound(s, isDrawColor(selected) ? selected : null)); }}>
              <option value="">{t("roundAll")}</option>
              {roundColors.map((color) => <option key={color} value={color}>{t(`colors.${color}`)}</option>)}
            </select>
          </label>
          <p role="status" className="flex flex-wrap items-center gap-2 font-semibold">
            {setup.roundColor && <Swatch color={setup.roundColor} />}
            {t("roundActive", { color: setup.roundColor ? t(`colors.${setup.roundColor}`) : t("roundAll"), count: openCount })}
          </p>
          <p className="text-sm text-cream/75">{t("roundHint")}</p>
          {active && <p className="text-sm font-semibold">{t(canRedraw ? "redrawColor" : "redrawEmpty", { color: t(`colors.${active.color}`) })}</p>}
        </div>
        {active && activePrize ? (
          <div className="grid gap-3 rounded-xl border-2 border-ink bg-brand p-4 text-center text-on-brand">
            <p className="text-sm font-bold">{t("called")}</p>
            <div role="status" className="rounded-lg border-2 border-[#120d17] py-3 font-display font-extrabold" style={{ background: DRAW_COLORS[active.color].background, color: DRAW_COLORS[active.color].text }}>
              <p className="text-3xl uppercase" data-testid="drawn-color">{t(`colors.${active.color}`)}</p>
              <p className="text-7xl tabular-nums" data-testid="drawn-number">{active.number}</p>
            </div>
            <p className="text-lg font-bold [overflow-wrap:anywhere]">{activePrize.name}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className="min-h-12 rounded-lg border-2 border-[#120d17] bg-[#120d17] px-3 font-extrabold text-white"
                onClick={() => save((s) => finishDraw(s, active.id, "claimed"))}>{t("claim")}</button>
              <button type="button" className="min-h-12 rounded-lg border-2 border-[#120d17] bg-white px-3 font-extrabold text-[#120d17]"
                onClick={() => save((s) => redrawAbsent(s, active.id, crypto.randomUUID()))}>{t(canRedraw ? "absent" : "absentOnly")}</button>
            </div>
          </div>
        ) : !size || !setup.prizes.length ? <p className="text-cream/80">{t("notReady")}</p>
          : !remaining.length ? <p role="status" className="font-bold">{t("allDone")}</p>
          : empty ? <p role="alert" className="error">{t(setup.roundColor ? "roundEmpty" : "poolEmpty")}</p> : (
            <ul className="grid gap-3">
              {remaining.map((p) => (
                <li key={p.id} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                  <span className="min-w-0"><span className="block font-bold [overflow-wrap:anywhere]">{p.name}</span>
                    <span className="text-sm text-cream/75">{t("left", { left: prizeLeft(setup, p), count: p.count })}</span></span>
                  <button type="button" className="btn-primary min-h-12" aria-label={t("drawFor", { name: p.name })}
                    onClick={() => save((s) => drawNumber(s, p.id, crypto.randomUUID()))}>{t("draw")}</button>
                </li>
              ))}
            </ul>
          )}
      </section>

      {setup.draws.length > 0 && (
        <section className="tc-number-history card space-y-3" aria-labelledby="nd-history">
          <h2 id="nd-history" className="text-2xl font-bold">{t("history")}</h2>
          <ol className="divide-y divide-line">
            {setup.draws.toReversed().map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline gap-x-3 py-2">
                <strong className="tabular-nums"><Swatch color={d.color} /> {t(`colors.${d.color}`)} {d.number}</strong>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{setup.prizes.find((p) => p.id === d.prizeId)?.name}</span>
                <span className="text-sm text-cream/75">{label[d.status]}</span>
              </li>
            ))}
          </ol>
          <button type="button" className="btn-ghost min-h-11" onClick={() => void copyList(setup)}>{t("copy")}</button>
          {copied && <p role="status" className="text-sm">{t(copied === "ok" ? "copied" : "copyFailed")}</p>}
          <div className="space-y-2 border-t border-line pt-3">
            <p className="text-sm text-cream/75">{askReset ? t("resetConfirm") : t("resetHint")}</p>
            {askReset ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary min-h-11" onClick={() => { save((s) => ({ ...s, draws: [] })); setAskReset(false); }}>{t("resetYes")}</button>
                <button type="button" className="btn-ghost min-h-11" onClick={() => setAskReset(false)}>{t("cancel")}</button>
              </div>
            ) : <button type="button" className="btn-ghost min-h-11" onClick={() => setAskReset(true)}>{t("resetDraws")}</button>}
          </div>
        </section>
      )}
    </div>
  );
}
