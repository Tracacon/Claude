import { WALKTHROUGH_URL } from "@/lib/event-pass/model";

export function EventWalkthroughLink({ label }: { label: string }) {
  return (
    <a className="btn-primary inline-flex min-h-11 shrink-0 items-center justify-center gap-2"
      href={WALKTHROUGH_URL} target="_blank" rel="noopener noreferrer">
      {label} <span aria-hidden="true">↗</span>
    </a>
  );
}
