import { describe, expect, it, vi } from "vitest";
import { createBinderSaveQueue } from "@/lib/binder-save-queue";

const initial = { name: "Mein Binder", color: "night", effect: "none", visibility: "public", cover: null };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

describe("Binder-Autosave & Fertig", () => {
  it("Fertig wartet auf die bestätigte Privatsphäre, auch während eines früheren Save", async () => {
    const draft = { ...initial };
    const first = deferred<{ id: string }>();
    const second = deferred<{ id: string }>();
    const save = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const queue = createBinderSaveQueue({ id: "binder", initial, read: () => draft, save, onId: vi.fn(), onStatus: vi.fn() });
    draft.name = "Neuer Name";
    void queue.flush();
    draft.visibility = "private";
    const navigate = vi.fn();
    const done = queue.flush().then(ok => { if (ok) navigate(); });
    expect(navigate).not.toHaveBeenCalled();
    first.resolve({ id: "binder" });
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0]).toMatchObject({ visibility: "private", id: "binder" });
    expect(navigate).not.toHaveBeenCalled();
    second.resolve({ id: "binder" });
    await done;
    expect(navigate).toHaveBeenCalledTimes(1);
    await queue.flush();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("Netzfehler blockiert Navigation, aber nicht einen erfolgreichen Retry", async () => {
    const draft = { ...initial, visibility: "private" };
    const onStatus = vi.fn();
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ id: "binder" });
    const queue = createBinderSaveQueue({ id: "binder", initial, read: () => draft, save, onId: vi.fn(), onStatus });
    expect(await queue.flush()).toBe(false);
    expect(onStatus).toHaveBeenLastCalledWith("error", "generic");
    expect(await queue.flush()).toBe(true);
    expect(onStatus).toHaveBeenLastCalledWith("saved");
  });

  it("nutzt nach teilweiser Anlage dieselbe ID und erzeugt keinen zweiten Binder", async () => {
    const save = vi.fn().mockResolvedValueOnce({ id: "new", error: "generic" }).mockResolvedValueOnce({ id: "new" });
    const onId = vi.fn();
    const queue = createBinderSaveQueue({ id: null, initial, read: () => initial, save, onId, onStatus: vi.fn() });
    expect(await queue.flush()).toBe(false);
    expect(await queue.flush()).toBe(true);
    expect(queue.getId()).toBe("new");
    expect(save.mock.calls[0][0].id).toBeNull();
    expect(save.mock.calls[1][0].id).toBe("new");
    expect(onId).toHaveBeenCalledTimes(1);
  });
});
