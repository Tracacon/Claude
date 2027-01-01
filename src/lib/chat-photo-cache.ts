/** Signierte Foto-URLs bleiben nur im Speicher des jeweiligen Chats, niemals im Browser-Speicher. */
const SAFE_LIFETIME = 55 * 60_000; // Supabase-Signatur ist 60 min gültig
const MAX_ENTRIES = 256;

export function createChatPhotoCache(now = Date.now) {
  type Entry = { promise: Promise<string | null>; expiresAt: number };
  const entries = new Map<string, Entry>();
  return {
    get(path: string, sign: () => Promise<string | null>) {
      const current = entries.get(path);
      if (current && current.expiresAt > now()) return current.promise;
      if (current) entries.delete(path);
      const promise = Promise.resolve().then(sign).catch(() => null);
      const entry = { promise, expiresAt: now() + SAFE_LIFETIME };
      entries.set(path, entry);
      // Ein Fehler darf das Foto nicht bis zum nächsten App-Neustart blockieren.
      void promise.then(url => {
        if (!url && entries.get(path) === entry) entries.delete(path);
      });
      if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
      return promise;
    },
  };
}

export type ChatPhotoCache = ReturnType<typeof createChatPhotoCache>;
