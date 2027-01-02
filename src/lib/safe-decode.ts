/** Adressteil lesbar machen. Kaputte Zeichen (z. B. „%E0“) bleiben stehen, statt die Seite abstürzen zu lassen. */
export function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
