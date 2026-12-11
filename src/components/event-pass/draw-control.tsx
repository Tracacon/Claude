import { randomUUID } from "node:crypto";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { closeProbeRegistration, operateDraw, operateProbe } from "@/lib/event-pass/actions";
import { claimCode, demoGuestHashes, rounds, roundBoard } from "@/lib/event-pass/data";
import { drawOpen, registerOpen, TEST_PASS_PATH, ticketNumber } from "@/lib/event-pass/model";
import { ProbeButton, StaffForm } from "@/components/event-pass/forms";
import { StageLaunch } from "./stage-launch";
import { Link } from "@/i18n/navigation";

export async function DrawControl({ probe }: { probe?: string } = {}) {
  const [t, pool, locale] = await Promise.all([getTranslations("EventPass"), rounds({ probe }), getLocale()]);
  if (probe && !pool.length) notFound();
  const base = probe ? `${TEST_PASS_PATH}/${probe}` : null;
  const submitAction = probe ? operateProbe.bind(null, probe) : operateDraw;
  const copy = {
    pending: t("pending"), unavailable: t("unavailable"), ok: t("saved"), closed: t("drawClosed"),
    stale: t("stale"), proof: t("wrongProof"), empty: t("empty"), active: t("active"), no_prize: t("noPrize"),
  };
  return <div className="mx-auto grid max-w-3xl gap-6">
    <header>
      <h1 className="text-5xl">{t(probe ? "probeTitle" : "manage")}</h1>
      {base && <p className="mt-2">{t("probeSteps")}</p>}
      <StageLaunch href={`/${locale}${base ?? "/messepass"}/buehne`} label={t("stageWindow")}
        fallback={t("stageWindowFallback")} blocked={t("stageWindowBlocked")} />
      {base && <Link href={`${base}/gast`} target="_blank" rel="noopener" className="ml-4 inline-flex min-h-12 items-center font-black underline">{t("probeGuest")}</Link>}
    </header>
    {!pool.length && <p role="status">{t("setupMissing")}</p>}
    {await Promise.all(pool.map(async r => {
      const board = await roundBoard(r.id);
      const info = board.info;
      const testCode = probe && board.active && info && demoGuestHashes(probe).includes(info.browser_hash)
        ? claimCode(info.browser_hash, board.active.id) : null;
      const claimed = new Set(board.draws.filter(d => d.status === "claimed").map(d => d.prize_id));
      const next = board.draws[0]?.status === "absent" ? board.prizes.find(p => p.id === board.draws[0].prize_id) : null;
      const available = next ? [next] : board.prizes.filter(p => !claimed.has(p.id));
      const formProps = { round: r.id, revision: r.revision, copy, submitAction };
      return <section key={r.id} className="grid gap-4 rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
        <h2 className="text-3xl">{t(r.bucket)}</h2>
        {probe && registerOpen(r) && <ProbeButton submitAction={closeProbeRegistration.bind(null, probe)}
          label={t("probeOpenDraw")} error={t("unavailable")} pendingLabel={t("pending")} />}
        <p>{t("stock", { count: board.prizes.length, claimed: claimed.size })}</p>
        {board.active && board.info ? <div className="grid gap-4 rounded-xl border-2 border-ink bg-night-3 p-4">
          <p className="font-black">{board.prizes.find(p => p.id === board.active?.prize_id)?.name}</p>
          <p className="font-mono text-3xl font-black">{ticketNumber(r.bucket, board.info.number)}</p>
          <StaffForm {...formProps} id={board.active.id} kind="claimed" button={t("claim")}>
            {testCode && <p className="font-bold">{t("probeDemoPickup")}: <code>{testCode}</code></p>}
            <label className="grid gap-1 font-bold">{t("claimProof")}
              <input name="proof" maxLength={8} required autoCapitalize="characters" autoComplete="off" className="min-h-12 rounded-md border border-ink px-3 uppercase" />
            </label>
            <label className="flex min-h-10 items-center gap-2 font-bold">
              <input type="checkbox" name="admission" value="checked" required />{t("admissionChecked")}
            </label>
          </StaffForm>
          <StaffForm {...formProps} id={board.active.id} kind="absent" button={t("skip")} />
        </div> : <div className="grid gap-3">
          {available.length === 0 && <p>{t("noPrize")}</p>}
          {available.map(prize => <StaffForm key={prize.id} {...formProps} id={prize.id} kind="draw"
            disabled={!drawOpen(r)} button={t(next ? "redrawButton" : "drawButton", { name: prize.name })} />)}
        </div>}
        <StaffForm {...formProps} id={randomUUID()} kind="add" button={t("addPrize")}>
          <label className="grid gap-1 font-bold">{t("prizeName")}
            <input name="name" required maxLength={90} className="min-h-12 rounded-md border border-ink px-3"/>
          </label>
        </StaffForm>
      </section>;
    }))}
  </div>;
}
