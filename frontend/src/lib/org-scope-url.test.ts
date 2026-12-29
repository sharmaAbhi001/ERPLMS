import { beforeEach, describe, expect, it, vi } from "vitest";
import { readScope, saveScope, withScope } from "@/lib/org-scope-url";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("window", { sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
});

describe("organization scope", () => {
  it("adds, replaces and removes the school without losing other parameters", () => {
    expect(withScope("/org/fees?tab=age", { school: 3, year: null })).toBe("/org/fees?tab=age&school=3");
    expect(withScope("/org/fees?school=3", { school: 5, year: "2026-27" })).toBe("/org/fees?school=5&year=2026-27");
    expect(withScope("/org/fees?school=3&year=2026-27", { school: null, year: null })).toBe("/org/fees");
  });
  it("remembers the choice when the address has none", () => {
    saveScope({ school: 7, year: "2026-27" });
    expect(readScope("")).toEqual({ school: 7, year: "2026-27" });
    expect(readScope("?school=2")).toEqual({ school: 2, year: null });
  });
  it("forgets the school once all schools is chosen", () => {
    saveScope({ school: 7, year: null });
    saveScope({ school: null, year: null });
    expect(readScope("")).toEqual({ school: null, year: null });
  });
  it("ignores a school that is not a number", () => expect(readScope("?school=abc").school).toBeNull());
});
