import { Link } from "@/i18n/navigation";
import { AreaHeader } from "@/components/area-navigation";

/** Überschrift eines Einstellungsbereichs mit sichtbarem Weg zurück zur Übersicht. */
export function SectionTitle({ title, back }: { title: string; back: string }) {
  return (
    <div>
      <Link href="/einstellungen" className="mb-1 inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-bold text-cream/75 hover:text-brand-ink">
        <span aria-hidden>←</span>{back}
      </Link>
      <AreaHeader title={title} />
    </div>
  );
}
