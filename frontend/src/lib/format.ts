/** Indian rupee, no decimals. `compact` gives ₹1.2L / ₹3.4Cr for tight spaces. */
export function formatINR(value: number, compact = false): string {
  const n = Number.isFinite(value) ? value : 0;
  if (compact) {
    const abs = Math.abs(n);
    if (abs >= 1e7) return `₹${trim(n / 1e7)}Cr`;
    if (abs >= 1e5) return `₹${trim(n / 1e5)}L`;
    if (abs >= 1e3) return `₹${trim(n / 1e3)}K`;
  }
  return n.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
}

function trim(n: number) {
  return n.toFixed(1).replace(/\.0$/, "");
}

/** Up to two initials from a name: "Green Valley Public School" → "GV". */
export function initials(name?: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return words
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** Dates follow the chosen language; numbers stay 0-9. */
export const uiLocale = () => (typeof document !== "undefined" && document.documentElement.lang === "hi" ? "hi-IN" : "en-IN");

/** Short Hindi months look broken ("दिस॰"), so Hindi uses the full name. */
export const uiMonth = () => (uiLocale() === "hi-IN" ? "long" : "short");

/** "1 Apr 2026" */
export function formatDate(value?: string | Date | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(uiLocale(), { day: "numeric", month: uiMonth(), year: "numeric" });
}
