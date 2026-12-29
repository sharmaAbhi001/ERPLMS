export type YearDraft = { name: string; startDate: string; endDate: string };

/** The Indian school year (April to March) that a date falls in. */
export function schoolYearFor(date: Date): YearDraft {
  const start = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return { name: `${start}-${String(start + 1).slice(2)}`, startDate: `${start}-04-01`, endDate: `${start + 1}-03-31` };
}

/** What the API needs for a new year. The code is internal, so it is made from the name. */
export function yearRequest(schoolId: number, year: YearDraft, status: "DRAFT" | "ACTIVE") {
  const code = `AY${year.name.toUpperCase().replace(/[^A-Z0-9]/g, "")}`;
  return { schoolId, academicYear: year.name.trim(), academicYearCode: code, startDate: year.startDate, endDate: year.endDate, status };
}

export function dayAfter(isoDay: string): Date {
  const [y, m, d] = isoDay.split("-").map(Number);
  return new Date(y!, m! - 1, d! + 1);
}
