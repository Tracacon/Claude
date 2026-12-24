"use client";

/**
 * Absende-Knopf, der beim Arbeiten zum Ladebalken schrumpft und danach wieder zum Knopf wird.
 * Der Balken zeigt, dass etwas läuft, keine genaue Prozentzahl (die kennt die App nicht).
 */
export function ProgressButton({ busy, disabled = false, label, busyLabel, className = "" }: {
  busy: boolean;
  disabled?: boolean;
  label: string;
  busyLabel: string;
  className?: string;
}) {
  return (
    <div className={`progress-button ${className}`} data-busy={busy || undefined}>
      <button type="submit" className="btn-primary" disabled={disabled || busy} aria-busy={busy}>
        {busy && <span aria-hidden className="progress-fill" />}
        <span className="progress-label">{busy ? busyLabel : label}</span>
      </button>
      {busy && <span aria-hidden className="progress-note">{busyLabel}</span>}
    </div>
  );
}
