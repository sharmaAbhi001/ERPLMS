import type { PillTone } from "@/components/portal/portal-kit";
import { formatDate } from "@/lib/format";
import { say } from "@/lib/words";

export type AbsenceStatus = "WAITING" | "ALLOWED" | "REFUSED";
export type Absence = { id: number; from: string; to: string; reason: string; status: AbsenceStatus; answer: string | null };
export type AbsenceRequest = Absence & { enrollmentId: number; studentName: string; className: string; sectionName: string; canAnswer: boolean };

export const ABSENCE_TONE: Record<AbsenceStatus, PillTone> = { WAITING: "warning", ALLOWED: "success", REFUSED: "danger" };
export const absenceText = (s: AbsenceStatus) => (s === "WAITING" ? say("Waiting for an answer") : s === "ALLOWED" ? say("Leave allowed") : say("Not allowed"));
export const absenceDays = (from: string, to: string) => (from === to ? formatDate(from) : say("{{from}} to {{to}}", { from: formatDate(from), to: formatDate(to) }));
