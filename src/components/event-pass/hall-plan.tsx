import { getTranslations } from "next-intl/server";

const spots = [
  { key: "entrance", x: 1.25, z: 17.65 },
  { key: "coat", x: 6.7, z: 2.85 },
  { key: "foyer", x: 10.1, z: 5.85 },
  { key: "hall", x: 28.9, z: 7.3 },
  { key: "stage", x: 28.25, z: .7 },
  { key: "trade", x: 15.85, z: 12.3 },
  { key: "food", x: 19.2, z: 20.25 },
  { key: "chill", x: 27.9, z: 17.8 },
  { key: "wc", x: 15.7, z: 2.85 },
] as const;

export async function HallPlan() {
  const t = await getTranslations("EventPass");
  return (
    <section id="hallenplan" aria-labelledby="hallenplan-titel" className="scroll-mt-24 rounded-2xl border-2 border-ink bg-night-2 p-4 shadow-pop sm:p-6">
      <h2 id="hallenplan-titel" className="text-3xl">{t("plan")}</h2>
      <p className="mb-4 text-sm">{t("planHint")}</p>
      <div className="rounded-xl border-2 border-ink bg-[#182334] p-2 sm:p-4">
        <svg viewBox="-1 -1 37 25" className="block h-auto w-full" role="img" aria-label={t("planAlt")}>
          <g stroke="#182334" strokeWidth=".2">
            <path d="M0 7.5H2.5V18H0Z M0 17.65H6.65V22.5H0Z" fill="#80b7ab" />
            <path d="M0 2.5H22V10H5.5V7.9H2.5V7.5H0Z" fill="#91ccb6" />
            <path d="M11 10H13.75V17H11Z" fill="#637b92" />
            <path d="M22 0H35V8.5H32.5V15.75H24.75V10.5H22Z" fill="#e1ae77" />
            <path d="M15.55 10H17.5V18H15.8V16.75H14.25V11H15.55Z" fill="#8bbeba" />
            <path d="M14.25 18H26.3V20.25H23.5V22.65H14.25Z" fill="#ebc47a" />
            <path d="M26.3 15.75H29.55V20.25H26.3Z" fill="#cfacdf" />
            <path d="M24.125 .05H32.375V1.19H24.125Z" fill="#af85ce" />
          </g>
          <g fill="none" stroke="#f8e9ae" strokeWidth=".21" strokeLinecap="round" strokeDasharray=".38 .45">
            <path d="M1.25 19.9V5.8H15.85V14.6M15.85 14.6V19.5H24.2M15.85 5.8H28V8.1L28.05 14.8V18.25"/>
          </g>
          <path d="M.8 19.35l.45-.55.45.55" fill="none" stroke="#182334" strokeWidth=".24" strokeLinecap="round" />
          {spots.map((s, i) => <g key={s.key} transform={`translate(${s.x} ${s.z})`}>
            <circle r=".69" fill="#182334" stroke="#fcf1d4" strokeWidth=".13" />
            <text dominantBaseline="central" textAnchor="middle" fill="#fff6e3" fontSize=".83" fontWeight="900" fontFamily="system-ui">{i + 1}</text>
          </g>)}
        </svg>
      </div>
      <ol className="mt-4 grid grid-cols-2 gap-x-2 gap-y-2 sm:grid-cols-3">
        {spots.map((s, i) => <li key={s.key} id={s.key === "trade" ? "trade-area" : undefined} className="flex scroll-mt-24 items-start gap-2 rounded text-sm font-bold target:outline-2 target:outline-brand">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-btn text-xs text-on-btn">{i + 1}</span>
          {t(`spot_${s.key}`)}
        </li>)}
      </ol>
    </section>
  );
}
