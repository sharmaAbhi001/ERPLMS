import type { PillTone } from "@/components/portal/portal-kit";

export type DayStatus = "PRESENT" | "ABSENT" | "LEAVE" | "TARDY" | "EARLY_OUT" | "EXCUSED";
export type Attendance = { days: Array<{ date: string; status: DayStatus }>; marked: number; came: number; absent: number; late: number; leave: number; percent: number | null };
export type Today = {
  today: string;
  /** Name of the holiday, or "SUNDAY". */
  holiday: string | null;
  status: DayStatus | null;
  attendance: { marked: number; came: number; percent: number | null };
  fees: { open: number; overdue: number; next: { date: string; amount: number } | null };
  homework: { todo: number; late: number; next: { id: number; title: string; course: string; dueDate: string | null } | null };
  dates: Array<{ id: string; title: string; type: string; startDate: string; endDate: string }>;
  notices: Array<{ id: number; title: string; publishedAt: string }>;
  lastExam: string | null;
};
export type Homework = { id: number; title: string; instructions: string | null; dueDate: string | null; maxMarks: number; answer: string | null; state: "TODO" | "HANDED_IN" | "MARKED"; marks: number | null };
export type Quiz = { id: number; title: string; questions: Array<{ prompt: string; options: string[] }>; tries: number; best: number | null; outOf: number };
export type Course = {
  id: number;
  title: string;
  parts: Array<{ id: number; title: string; lessons: Array<{ id: number; title: string; content: string | null; link: string | null; done: boolean }> }>;
  homework: Homework[];
  quizzes: Quiz[];
};
export type Learning = { enrollmentId: number | null; courses: Course[] };

export const DAY_TONE: Record<DayStatus, PillTone> = { PRESENT: "success", ABSENT: "danger", LEAVE: "neutral", EXCUSED: "neutral", TARDY: "warning", EARLY_OUT: "warning" };

/** What a family should act on, most urgent first. Empty means all is well. */
export type Alert = { key: "absent" | "overdue" | "lateHomework" | "lowAttendance"; tone: PillTone; to: string };
export function alertsOf(d: Today): Alert[] {
  const list: Alert[] = [];
  if (d.status === "ABSENT") list.push({ key: "absent", tone: "danger", to: "../attendance" });
  if (d.fees.overdue > 0) list.push({ key: "overdue", tone: "danger", to: "../my-fees" });
  if (d.homework.late > 0) list.push({ key: "lateHomework", tone: "warning", to: "../lms" });
  // 75% is what boards ask for before an exam. A few days are too few to judge.
  if (d.attendance.percent !== null && d.attendance.marked >= 10 && d.attendance.percent < 75) list.push({ key: "lowAttendance", tone: "warning", to: "../attendance" });
  return list;
}

/** Homework to do first, the earliest date on top, then handed in, then marked. */
export function sortHomework(courses: Course[]) {
  const order = { TODO: 0, HANDED_IN: 1, MARKED: 2 };
  return courses
    .flatMap((c) => c.homework.map((h) => ({ ...h, course: c.title })))
    .sort((a, b) => order[a.state] - order[b.state] || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
}

/** "22 March" in the language the reader chose. */
export const dayText = (iso: string, lang: string, weekday = false) =>
  new Date(`${iso.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString(lang.startsWith("hi") ? "hi-IN" : "en-IN", { day: "numeric", month: "long", ...(weekday ? { weekday: "long" as const } : {}), timeZone: "UTC" });
