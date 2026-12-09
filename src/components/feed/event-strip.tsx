import { Link } from "@/i18n/navigation";
import { eventSheet } from "@/lib/event-format";
import type { EventSummary } from "@/lib/events";

/** Termine als runde Kacheln oben im Feed, wie die Story-Leiste bei Instagram */
export function EventStrip({ events, locale, allLabel }: { events: EventSummary[]; locale: string; allLabel: string }) {
  return (
    <nav aria-label={allLabel} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex gap-4 pb-1">
        {events.map((e) => {
          const s = eventSheet(e, locale);
          return (
            <li key={e.id} className="w-[72px] shrink-0">
              <Link href={`/termine/${e.id}`} className="flex flex-col items-center gap-1.5 text-center">
                <span className={`rounded-full border-[3px] border-ink p-[3px] ${e.checked_in ? "bg-night-3" : "bg-brand"}`}>
                  <span className="flex size-[58px] flex-col items-center justify-center rounded-full border-2 border-ink bg-night-2 font-display leading-none">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-brand-ink">{s.month}</span>
                    <span className="text-2xl font-extrabold">{s.day}</span>
                  </span>
                </span>
                <span className="line-clamp-2 w-full break-words text-[11px] font-bold leading-tight text-cream/85 [hyphens:auto]">{e.city ?? e.name}</span>
              </Link>
            </li>
          );
        })}
        <li className="w-[72px] shrink-0">
          <Link href="/termine" className="flex flex-col items-center gap-1.5 text-center">
            <span className="flex size-[67px] items-center justify-center rounded-full border-[3px] border-dashed border-ink bg-sun text-2xl font-extrabold text-[#120d17]">→</span>
            <span className="text-xs text-cream/80">{allLabel}</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}
