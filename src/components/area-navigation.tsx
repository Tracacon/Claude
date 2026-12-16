import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { AreaIcon, type AreaIconName } from "./area-icons";

export type AreaLink = {
  href: string;
  icon: AreaIconName;
  label: string;
  hint?: string;
  count?: number;
};

export function AreaHeader({ title, intro, eyebrow, children }: {
  title: string; intro?: string; eyebrow?: string; children?: ReactNode;
}) {
  return (
    <header className="relative isolate overflow-hidden rounded-[1.65rem] border-2 border-ink bg-night-2 px-5 py-5 shadow-pop sm:px-7 sm:py-7">
      <span aria-hidden className="pointer-events-none absolute -right-7 -top-14 -z-10 size-40 rotate-12 rounded-[2rem] border-2 border-brand/40 bg-brand/12 sm:size-48" />
      {eyebrow && <span className="inline-flex rounded-full border border-line bg-night px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-cream">{eyebrow}</span>}
      <h1 className="mt-1 text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
      {intro && <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-cream/75 sm:text-base">{intro}</p>}
      {children && <div className="mt-4">{children}</div>}
    </header>
  );
}

export function AreaLinkGroup({ title, items, columns = false }: {
  title?: string; items: readonly AreaLink[]; columns?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section aria-label={title} className="min-w-0 space-y-2.5">
      {title && <h2 className="px-0.5 text-xl font-bold">{title}</h2>}
      <ul className={columns ? "grid gap-2 sm:grid-cols-2" : "grid gap-2"}>
        {items.map(({ href, label, icon, hint, count }) => (
          <li key={href} className="min-w-0">
            <Link href={href} className="group flex h-full min-h-14 items-center gap-3 rounded-xl border border-line bg-night-2 px-3 py-2.5 outline-offset-2 transition-colors hover:border-brand-ink/60 hover:bg-tint/5 focus-visible:outline-2 focus-visible:outline-brand-ink">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-brand-ink/20 bg-brand/12 text-brand-ink"><AreaIcon name={icon} /></span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-extrabold leading-tight sm:text-base">{label}</span>
                {hint && <span className="mt-0.5 block text-xs leading-snug text-cream/75 sm:text-sm">{hint}</span>}
              </span>
              {Boolean(count && count > 0) && <span className="shrink-0 rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">{count}</span>}
              <AreaIcon name="right" className="size-4 shrink-0 text-cream/65 group-hover:text-brand-ink" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
