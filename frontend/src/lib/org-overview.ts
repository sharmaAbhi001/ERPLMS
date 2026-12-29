import type { PillTone } from "@/components/portal/portal-kit";
import { formatINR } from "@/lib/format";

export type SchoolRow = {
  id: number;
  name: string;
  city: string | null;
  board: string | null;
  principal: string | null;
  year: { id: number; name: string } | null;
  students: number;
  teachers: number;
  /** Null when the module is not in the school's plan. */
  attendance: { day: string | null; isToday: boolean; pct: number | null; sectionsMarked: number; sectionsTotal: number } | null;
  fees: { due: number; collected: number; pct: number | null; outstanding: number; hasFees: boolean } | null;
  marks: { expected: number; entered: number; pending: number } | null;
  status: { key: "SETUP_PENDING" | "NEEDS_ATTENTION" | "MARKS_PENDING" | "ON_TRACK"; label: string };
};

export type AttentionItem = {
  schoolId: number;
  schoolName: string;
  topic: "fees" | "attendance" | "exams" | "school";
  tone: PillTone;
  statusLabel: string;
  title: string;
  detail: string;
};

export type Overview = {
  day: string;
  today: string;
  month: { key: string; name: string };
  schools: SchoolRow[];
  totals: {
    students: number;
    teachers: number;
    schools: number;
    attendance: { day: string | null; isToday: boolean; pct: number | null; sectionsMarked: number; sectionsTotal: number } | null;
    fees: { due: number; collected: number; pct: number | null; outstanding: number } | null;
  };
  feeMonths: Array<{ key: string; name: string; due: number; collected: number }>;
  attention: AttentionItem[];
};

export const STATUS_TONE: Record<SchoolRow["status"]["key"], PillTone> = {
  NEEDS_ATTENTION: "danger",
  MARKS_PENDING: "warning",
  SETUP_PENDING: "neutral",
  ON_TRACK: "success",
};

export const count = (n: number) => n.toLocaleString("en-IN");
export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

/** "Mon, 28 Dec" for a stored day such as 2026-12-28. */
export const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function topicPath(item: Pick<AttentionItem, "topic" | "schoolId">) {
  return item.topic === "school" ? `/org/schools/${item.schoolId}` : `/org/${item.topic}`;
}

/** The answer to "are my schools all right?" in one sentence. */
export function overviewSummary(rows: SchoolRow[]): string {
  const n = (key: SchoolRow["status"]["key"]) => rows.filter((r) => r.status.key === key).length;
  const attention = n("NEEDS_ATTENTION");
  const marks = n("MARKS_PENDING");
  const setup = n("SETUP_PENDING");
  if (rows.length === 1) {
    if (attention) return "This school needs attention.";
    if (marks) return "This school has exam marks still to enter.";
    if (setup) return "This school is not set up yet.";
    return "This school is on track.";
  }
  const parts: string[] = [];
  if (attention) parts.push(`${attention} of ${rows.length} schools ${attention === 1 ? "needs" : "need"} attention`);
  if (marks) parts.push(`${marks} ${marks === 1 ? "has" : "have"} exam marks still to enter`);
  if (setup) parts.push(`${setup} ${setup === 1 ? "is" : "are"} not set up yet`);
  if (!parts.length) return `All ${rows.length} schools are on track.`;
  if (!attention) parts[0] = parts[0]!.replace(/^(\d+)/, `$1 of ${rows.length} schools`);
  return `${parts.join(", ")}.`;
}

type Card = { label: string; value: string; note: string };

export function studentsNote(schools: number, teachers: number): string {
  if (schools === 1) return teachers ? `With ${plural(teachers, "teacher")}` : "No teachers added yet";
  return `In ${count(schools)} schools, with ${teachers ? plural(teachers, "teacher") : "no teachers yet"}`;
}

export function attendanceCard(d: Overview): Card {
  const a = d.totals.attendance;
  const label = "Attendance today";
  if (!a) return { label, value: "Not in plan", note: "Attendance is not part of the plan" };
  if (!d.totals.students) return { label, value: "Not marked", note: "Starts once students are added" };
  const marked = `${count(a.sectionsMarked)} of ${plural(a.sectionsTotal, "section")} marked`;
  if (a.pct === null || !a.day) return { label, value: "Not marked", note: `None of ${plural(a.sectionsTotal, "section")} marked this week` };
  if (a.isToday) return { label, value: `${a.pct}%`, note: marked };
  return {
    label: `Attendance on ${shortDay(a.day)}`,
    value: `${a.pct}%`,
    note: d.day === d.today ? `${marked} that day. Today is not marked yet` : `${marked} on the last school day`,
  };
}

export function feeCards(d: Overview): [Card, Card] {
  const f = d.totals.fees;
  const labels = [d.day === d.today ? "Collected this month" : `Collected for ${d.month.name}`, "Total outstanding"] as const;
  if (!f) {
    const out = { value: "Not in plan", note: "Fees are not part of the plan" };
    return [{ label: labels[0], ...out }, { label: labels[1], ...out }];
  }
  return [
    {
      label: labels[0],
      value: formatINR(f.collected),
      note: f.pct === null ? `No fees are due yet in ${d.month.name}` : `${f.pct}% of ${formatINR(f.due)} due in ${d.month.name}`,
    },
    { label: labels[1], value: formatINR(f.outstanding), note: f.outstanding > 0 ? `Unpaid fees up to ${d.month.name}` : `Nothing unpaid up to ${d.month.name}` },
  ];
}
