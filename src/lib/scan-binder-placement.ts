/** The binder RPC writes up to 100 rows atomically. */
export const MAX_SCAN_BATCH = 100;

export function arrangeBinderCopies<T extends { quantity: number; pocket: number | null }>(rows: T[], separate: boolean): T[] {
  if (!separate) return rows;
  // Place cards from photographed binder pockets first so automatic placement cannot occupy them.
  const fixed = rows.filter((card) => card.pocket !== null).map((card) => ({ ...card, quantity: 1 }));
  const free = rows.flatMap((card) => Array.from(
    { length: card.quantity - (card.pocket !== null ? 1 : 0) },
    () => ({ ...card, quantity: 1, pocket: null }),
  ));
  return [...fixed, ...free];
}
