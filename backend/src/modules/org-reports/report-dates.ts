const DAY = 86_400_000;

/** Today in India as UTC midnight, which is how attendance and due dates are stored. */
export function schoolToday(now = new Date()): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  return new Date(`${ymd}T00:00:00.000Z`);
}

export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const monthKey = (d: Date) => d.toISOString().slice(0, 7);
export const startOfNextMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));

export const monthName = (key: string) =>
  new Date(`${key}-01T00:00:00.000Z`).toLocaleString("en-IN", { month: "long", timeZone: "UTC" });

/** Reports on a finished year stop at its last day instead of running up to today. */
export function reportDay(today: Date, yearEnds: Date[]): Date {
  if (!yearEnds.length) return today;
  const last = new Date(Math.max(...yearEnds.map((d) => d.getTime())));
  const lastDay = new Date(`${isoDay(last)}T00:00:00.000Z`);
  return lastDay < today ? lastDay : today;
}

type Year = { id: number; schoolId: number; academicYear: string; startDate: Date; endDate: Date; status: string; isCurrent: boolean };

/** The year a school is working in: marked current, else covering today, else the latest active one. */
export function pickYear<T extends Year>(years: T[], today: Date, name?: string): T | null {
  if (name) return years.find((y) => y.academicYear === name) ?? null;
  const latestFirst = [...years].sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
  return (
    latestFirst.find((y) => y.isCurrent) ??
    latestFirst.find((y) => y.status === "ACTIVE" && y.startDate <= today && y.endDate >= today) ??
    latestFirst.find((y) => y.status === "ACTIVE") ??
    null
  );
}
