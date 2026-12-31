"use client";
import { InlineIcon } from "@/components/area-icons";

export function PrintButton({ label }: { label: string }) {
  return <button type="button" className="btn-primary" onClick={() => window.print()}><InlineIcon name="printer" /> {label}</button>;
}
