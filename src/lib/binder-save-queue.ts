import type { BinderAutosave } from "@/lib/actions/binders";

type Draft = Omit<BinderAutosave, "id">;
type Result = { id?: string; error?: string };
type Status = "saving" | "saved" | "error";

/** Serialisiert Save-RPCs, wartet beim Fertig-Klick auch auf eine neuere Änderung. */
export function createBinderSaveQueue({ id, initial, read, save, onId, onStatus }: {
  id: string | null;
  initial: Draft;
  read: () => Draft;
  save: (draft: BinderAutosave) => Promise<Result>;
  onId: (id: string) => void;
  onStatus: (status: Status, error?: string) => void;
}) {
  let currentId = id;
  let saved = id ? JSON.stringify(initial) : null;
  let inFlight: Promise<boolean> | null = null;

  async function drain(): Promise<boolean> {
    for (;;) {
      const draft = read();
      const key = JSON.stringify(draft);
      if (key === saved) return true;
      if (!draft.name.trim()) {
        onStatus("error", "binder_name_required");
        return false;
      }
      onStatus("saving");
      try {
        const result = await save({ ...draft, id: currentId });
        if (!currentId && result.id) {
          currentId = result.id;
          onId(result.id);
        }
        if (result.error || !currentId) {
          onStatus("error", result.error ?? "generic");
          return false;
        }
        saved = key;
        // Aenderungen, die waehrend eines Requests entstanden, muessen vor Navigation gespeichert sein.
        if (JSON.stringify(read()) === saved) {
          onStatus("saved");
          return true;
        }
      } catch {
        // Ein Netzabbruch darf keinen dauerhaft gesperrten Queue-Zustand hinterlassen.
        onStatus("error", "generic");
        return false;
      }
    }
  }

  return {
    getId: () => currentId,
    flush(): Promise<boolean> {
      if (inFlight) return inFlight;
      inFlight = drain().finally(() => { inFlight = null; });
      return inFlight;
    },
  };
}
