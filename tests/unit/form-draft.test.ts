import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDraft, formValues, readDraft, writeDraft } from "@/lib/form-draft";

describe("Entwürfe", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it("merkt sich Werte einen Tag lang, getrennt nach Schlüssel", () => {
    writeDraft("a", { title: "Elsa" }, 1000);
    expect(readDraft("a", 2000)).toEqual({ title: "Elsa" });
    expect(readDraft("b", 2000)).toBeNull();
    expect(readDraft("a", 1000 + 24 * 60 * 60_000)).toBeNull();
    clearDraft("a");
    expect(readDraft("a", 2000)).toBeNull();
  });

  it("bleibt ohne Speicher ruhig", () => {
    vi.stubGlobal("sessionStorage", undefined);
    expect(() => writeDraft("a", "x")).not.toThrow();
    expect(readDraft("a")).toBeNull();
  });

  it("liest Formulare ohne Dateien und React-Felder", () => {
    const data = new FormData();
    data.append("title", "Elsa");
    data.append("events", "1");
    data.append("events", "2");
    data.append("datei", new File(["x"], "x.jpg"));
    data.append("$ACTION_KEY", "k");
    expect(formValues(data)).toEqual({ title: "Elsa", events: "1,2" });
  });
});
