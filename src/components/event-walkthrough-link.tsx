import { Link } from "@/i18n/navigation";

export const DAS_K_EVENT_ID = "c770cd6b-d38a-4269-ab29-d157e2c71f03";

export function EventWalkthroughLink({ label, eventId = DAS_K_EVENT_ID, className }: { label: string; eventId?: string; className?: string }) {
  return (
    <Link className={className ?? "btn-primary inline-flex min-h-11 shrink-0 items-center justify-center gap-2"}
      href={`/termine/${eventId}/rundgang`}>
      {label} <span aria-hidden="true">→</span>
    </Link>
  );
}
