import { Link } from "@/i18n/navigation";
import { tourHref } from "@/lib/tour-stand-link";

export const DAS_K_EVENT_ID = "c770cd6b-d38a-4269-ab29-d157e2c71f03";

export function EventWalkthroughLink({
  label,
  eventId = DAS_K_EVENT_ID,
  stand = null,
  className,
}: {
  label: string;
  eventId?: string;
  stand?: number | null;
  className?: string;
}) {
  return (
    <Link className={className ?? "btn-primary inline-flex min-h-11 shrink-0 items-center justify-center gap-2"}
      href={tourHref(eventId, stand)}>
      {label} <span aria-hidden="true">→</span>
    </Link>
  );
}
