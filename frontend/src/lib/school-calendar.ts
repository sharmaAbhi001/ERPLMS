import { uiLocale, uiMonth } from "@/lib/format";
import { say } from "@/lib/words";

export type EventType = "HOLIDAY" | "EXAM" | "MEETING" | "EVENT";
export type CalendarItem = {
  id: string;
  title: string;
  type: EventType;
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string;
  note: string | null;
  /** Comes from the exam plan, so it is changed there. */
  fixed: boolean;
};

export const EVENT_LABEL: Record<EventType, string> = { HOLIDAY: "Holiday", EXAM: "Exam", MEETING: "Meeting", EVENT: "Event" };

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** Today in India, whatever the clock of the device says. */
export const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

export const onDay = (items: CalendarItem[], day: string) => items.filter((e) => e.startDate <= day && e.endDate >= day);

/** Weeks of a month from Monday to Sunday; null outside the month. */
export function monthWeeks(month: string): Array<Array<string | null>> {
  const first = utc(`${month}-01`);
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: Array<string | null> = Array.from({ length: (first.getUTCDay() + 6) % 7 }, () => null);
  for (let d = 1; d <= days; d += 1) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export function addMonths(month: string, n: number): string {
  const d = utc(`${month}-01`);
  return isoDay(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))).slice(0, 7);
}

export const monthTitle = (month: string) => utc(`${month}-01`).toLocaleDateString(uiLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
const short = (iso: string) => utc(iso).toLocaleDateString(uiLocale(), { day: "numeric", month: uiMonth(), timeZone: "UTC" });
const weekday = (iso: string) => utc(iso).toLocaleDateString(uiLocale(), { weekday: "long", timeZone: "UTC" });

/** "Monday, 22 Mar" or "22 Mar to 26 Mar". */
export const whenText = (e: Pick<CalendarItem, "startDate" | "endDate">) =>
  e.startDate === e.endDate ? `${weekday(e.startDate)}, ${short(e.startDate)}` : say("{{from}} to {{to}}", { from: short(e.startDate), to: short(e.endDate) });

/** "Today", "Tomorrow" or "In 5 days". */
export function howSoon(e: Pick<CalendarItem, "startDate" | "endDate">, now: string): string {
  if (e.startDate <= now && e.endDate >= now) return say("Today");
  const days = Math.round((utc(e.startDate).getTime() - utc(now).getTime()) / 86_400_000);
  return days === 1 ? say("Tomorrow") : say("In {{n}} days", { n: days });
}
