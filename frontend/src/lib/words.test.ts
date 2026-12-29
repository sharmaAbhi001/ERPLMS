import { describe, expect, it } from "vitest";
import hi from "@/locales/hi-words.json";

const files = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.ts", "!./words.ts"], { query: "?raw", import: "default", eager: true });

/** The first argument of every `w(...)` and `say(...)`, with its quoted sentences. */
function sentences(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/\b(?:w|say)\(/g)) {
    let depth = 0;
    let i = m.index + m[0].length;
    const from = i;
    for (let quote = ""; i < code.length; i += 1) {
      const c = code[i]!;
      if (quote) { if (c === quote) quote = ""; continue; }
      if (c === '"') quote = c;
      else if (c === "(") depth += 1;
      else if (c === ")" && depth-- === 0) break;
      else if (c === "," && depth === 0) break;
    }
    // In `n === 1 ? "a" : "b"` both are sentences.
    out.push(...[...code.slice(from, i).replace(/\/_\/g, " "/g, "").matchAll(/"([^"]+)"/g)].map((x) => x[1]!));
  }
  return out;
}
const slots = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Hindi sentences", () => {
  it("has Hindi for every sentence said with w() or say()", () => {
    const missing = Object.values(files).flatMap(sentences).filter((s) => !(s in hi));
    expect(Object.keys(files).length).toBeGreaterThan(100);
    expect([...new Set(missing)]).toEqual([]);
  });
  it("keeps the same names and numbers in the Hindi", () => {
    for (const [en, text] of Object.entries(hi)) expect(slots(text), en).toEqual(slots(en));
  });
});
