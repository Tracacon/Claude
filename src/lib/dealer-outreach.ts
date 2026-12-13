export type DealerBookingRow = {
  name: string;
  portal?: "ready" | "linked" | "ambiguous" | "unavailable" | "contact" | "account" | "waiting" | "rejected" | "expired" | "preview";
  nickname: string | null;
  odoo_partner_id?: number | null;
  user_id?: string | null;
  status?: "pending" | "approved" | "rejected" | null;
};

export type OutreachContact = {
  key: string;
  name: string;
  stand: number | null;
  status: "unmatched" | "noMatch" | "linked" | "pending" | "approved" | "rejected";
};

type HallStand = { nr: number; name: string; odoo?: number };

/** E-Mail-Abgleich ist nicht dasselbe wie Händlerfreigabe. Alte SQL-Versionen liefern nur den Nickname. */
export function hasMatchedDealerAccount(b: DealerBookingRow) {
  return Boolean(b.user_id || b.nickname || b.status);
}

/** Ein Planstand ist keine Buchung. Nur eindeutige Kontakt-IDs verknüpfen, nicht die Namen. */
export function dealerOutreach(bookings: DealerBookingRow[], stands: HallStand[], label: (nr: number) => number) {
  const claimed = new Set<number>();
  const contacts: OutreachContact[] = bookings.map((b, index) => {
    const matches = b.odoo_partner_id ? stands.filter(s => s.odoo === b.odoo_partner_id) : [];
    const stand = matches.length === 1 ? matches[0] : null;
    if (stand) claimed.add(stand.nr);
    return {
      key: `booking-${index}`,
      name: b.name,
      stand: stand ? label(stand.nr) : null,
      status: b.status ?? (hasMatchedDealerAccount(b) ? "linked" : "noMatch"),
    };
  });

  // Auch Händler ohne Odoo-Treffer einladen können, ohne einen fremden App-Account zuzuweisen.
  for (const stand of stands) {
    if (!claimed.has(stand.nr) && stand.name.toUpperCase() !== "TRACACON" && !/^Stand \d+$/i.test(stand.name)) contacts.push({ key: `stand-${stand.nr}`, name: stand.name, stand: label(stand.nr), status: "unmatched" });
  }
  return { contacts, matchedStands: claimed.size, linked: bookings.filter(hasMatchedDealerAccount).length };
}
