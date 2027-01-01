/** Supabase liefert je Abfrage höchstens 1.000 Zeilen, auch wenn ein höheres limit() angegeben ist. */
export const ROWS_PER_PAGE = 1000;

type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Alle Zeilen einer Abfrage holen, Seite für Seite. Die Abfrage braucht eine eindeutige Sortierung,
 * sonst können Zeilen doppelt kommen oder fehlen. Bei einem Fehler gibt es keine halben Ergebnisse.
 */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Page<T>>, maxPages = 50): Promise<Page<T>> {
  const rows: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await page(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < ROWS_PER_PAGE) break;
  }
  return { data: rows, error: null };
}
