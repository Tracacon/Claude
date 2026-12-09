import { Link } from "@/i18n/navigation";

/** Überschrift eines Einstellungsbereichs mit Weg zurück zur Übersicht */
export function SectionTitle({ title, back }: { title: string; back: string }) {
  return (
    <div className="flex items-center gap-2">
      <Link href="/einstellungen" className="rounded-lg px-2 py-1 text-cream/70 hover:bg-tint/5" aria-label={back}>←</Link>
      <h1 className="text-2xl font-bold">{title}</h1>
    </div>
  );
}
