import { describe, expect, it } from "vitest";
import { DEALER_RELEASE_TAG_ID, isTableBooking, isTablePaid, type OdooInvoice } from "@/lib/event-details";

// Regel des Auftraggebers: Händler eines Termins ist nur, wer für genau diesen Termin einen Tisch gebucht hat.
describe("isTableBooking", () => {
  const tische = new Set([11]);

  it("zählt eine bestätigte Buchung auf ein Tisch-Ticket", () => {
    expect(isTableBooking({ event_ticket_id: [11, "Händlertisch"], sale_status: "sold" }, tische)).toBe(true);
  });

  it("zählt keine Anmeldung ohne Ticket", () => {
    expect(isTableBooking({ event_ticket_id: false, sale_status: "sold" }, tische)).toBe(false);
  });

  it("zählt kein anderes Ticket (z. B. Besucher)", () => {
    expect(isTableBooking({ event_ticket_id: [99, "Besucher"], sale_status: "sold" }, tische)).toBe(false);
  });

  it("zählt keine unbestätigte oder kostenlose Anmeldung", () => {
    expect(isTableBooking({ event_ticket_id: [11, "Händlertisch"], sale_status: "to_pay" }, tische)).toBe(false);
    expect(isTableBooking({ event_ticket_id: [11, "Händlertisch"], sale_status: "free" }, tische)).toBe(false);
    expect(isTableBooking({ event_ticket_id: [11, "Händlertisch"] }, tische)).toBe(false);
  });
});

// Entscheidung des Auftraggebers (12.12.): nur bezahlte Tische zeigen, dazu eine Freigabe von Hand.
describe("isTablePaid", () => {
  const inv = (rows: OdooInvoice[]) => new Map(rows.map((m) => [m.id, m]));
  const bezahlt: OdooInvoice = { id: 1, move_type: "out_invoice", state: "posted", payment_state: "paid", amount_total: 238 };
  const offen: OdooInvoice = { id: 2, move_type: "out_invoice", state: "posted", payment_state: "not_paid", amount_total: 238 };
  const entwurf: OdooInvoice = { id: 3, move_type: "out_invoice", state: "draft", payment_state: "not_paid", amount_total: 595 };
  const storniert: OdooInvoice = { id: 4, move_type: "out_invoice", state: "cancel", payment_state: "not_paid", amount_total: 238 };
  const gutschriftStorniert: OdooInvoice = { id: 5, move_type: "out_refund", state: "cancel", payment_state: "not_paid", amount_total: 119 };

  it("zählt einen Auftrag mit bezahlter Rechnung", () => {
    expect(isTablePaid({ amount_total: 238, invoice_ids: [1], tag_ids: [] }, inv([bezahlt]))).toBe(true);
  });

  it("zählt nicht bei offener Rechnung, Entwurf oder ohne Rechnung", () => {
    expect(isTablePaid({ amount_total: 238, invoice_ids: [2], tag_ids: [] }, inv([offen]))).toBe(false);
    expect(isTablePaid({ amount_total: 595, invoice_ids: [3], tag_ids: [] }, inv([entwurf]))).toBe(false);
    expect(isTablePaid({ amount_total: 238, invoice_ids: [], tag_ids: [] }, inv([]))).toBe(false);
    expect(isTablePaid(undefined, inv([]))).toBe(false);
  });

  it("übergeht stornierte Rechnungen und Gutschriften", () => {
    expect(isTablePaid({ amount_total: 238, invoice_ids: [4, 1, 5], tag_ids: [] }, inv([storniert, bezahlt, gutschriftStorniert]))).toBe(true);
  });

  it("zählt nicht, wenn nur ein Teil des Auftrags bezahlt ist", () => {
    expect(isTablePaid({ amount_total: 476, invoice_ids: [1], tag_ids: [] }, inv([bezahlt]))).toBe(false);
    expect(isTablePaid({ amount_total: 476, invoice_ids: [1, 2], tag_ids: [] }, inv([bezahlt, offen]))).toBe(false);
  });

  it("zählt bei Freigabe von Hand auch ohne Zahlung", () => {
    expect(isTablePaid({ amount_total: 238, invoice_ids: [2], tag_ids: [DEALER_RELEASE_TAG_ID] }, inv([offen]))).toBe(true);
  });
});
