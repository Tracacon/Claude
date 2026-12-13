import { describe, expect, it } from "vitest";
import { isDealerReleased, isTableBooking } from "@/lib/event-details";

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

// Entscheidung des Auftraggebers (12.12.): Ein Händler erscheint erst, wenn das Team ihn von Hand freigegeben hat
// (Haken „Händler freigegeben“ am Verkaufsauftrag in Odoo). Eine gebuchte Zahlung allein reicht nicht.
describe("isDealerReleased", () => {
  it("zählt nur mit gesetztem Haken", () => {
    expect(isDealerReleased({ id: 1, x_haendler_freigegeben: true })).toBe(true);
  });

  it("zählt nicht ohne Haken, ohne Feld oder ohne Auftrag", () => {
    expect(isDealerReleased({ id: 1, x_haendler_freigegeben: false })).toBe(false);
    expect(isDealerReleased({ id: 1 })).toBe(false);
    expect(isDealerReleased({ id: 1, x_haendler_freigegeben: "true" })).toBe(false);
    expect(isDealerReleased(undefined)).toBe(false);
  });
});
