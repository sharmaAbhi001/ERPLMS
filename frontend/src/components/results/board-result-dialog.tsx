import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiPost, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import {
  BOARD_LEVEL_LABEL,
  divisionFor,
  gradeFor,
  pct,
  type BoardLevel,
  type BoardResult,
  type BoardResultStatus,
} from "@/lib/results";

export type BoardStudentOption = {
  id: number;
  label: string;
  className?: string;
};

type SubjectRow = {
  subjectCode: string;
  subjectName: string;
  maxMarks: string;
  obtainedMarks: string;
  grade: string;
};

const BOARDS = [
  "CBSE",
  "CISCE (ICSE/ISC)",
  "NIOS",
  "State Board",
  "IB",
  "Cambridge (CAIE)",
];

const STREAMS = ["", "Science", "Commerce", "Arts / Humanities", "Vocational"];

const STATUSES: Array<{ value: BoardResultStatus; label: string }> = [
  { value: "PASS", label: "Passed" },
  { value: "COMPARTMENT", label: "Compartment" },
  { value: "FAIL", label: "Not qualified" },
  { value: "AWAITED", label: "Result awaited" },
];

/** Class 10 core subjects; a sensible starting sheet the clerk can edit down. */
const DEFAULT_SUBJECTS: Record<BoardLevel, SubjectRow[]> = {
  CLASS_10: [
    { subjectCode: "184", subjectName: "English", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "002", subjectName: "Hindi", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "041", subjectName: "Mathematics", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "086", subjectName: "Science", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "087", subjectName: "Social Science", maxMarks: "100", obtainedMarks: "", grade: "" },
  ],
  CLASS_12: [
    { subjectCode: "301", subjectName: "English Core", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "041", subjectName: "Mathematics", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "042", subjectName: "Physics", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "043", subjectName: "Chemistry", maxMarks: "100", obtainedMarks: "", grade: "" },
    { subjectCode: "083", subjectName: "Computer Science", maxMarks: "100", obtainedMarks: "", grade: "" },
  ],
};

function emptyRow(): SubjectRow {
  return { subjectCode: "", subjectName: "", maxMarks: "100", obtainedMarks: "", grade: "" };
}

function toRows(result: BoardResult): SubjectRow[] {
  const subjects = Array.isArray(result.subjects) ? result.subjects : [];
  if (!subjects.length) return [emptyRow()];
  return subjects.map((s) => ({
    subjectCode: s.subjectCode,
    subjectName: s.subjectName,
    maxMarks: String(s.maxMarks),
    obtainedMarks: String(s.obtainedMarks),
    grade: s.grade ?? "",
  }));
}

/**
 * Record a board marksheet.
 *
 * Totals, percentage and division are **not** entered: the same arithmetic runs on the
 * server when the row is saved, so letting a clerk type a total that disagrees with the
 * subject rows would only create two answers to the same question.
 */
export function BoardResultDialog({
  open,
  onOpenChange,
  schoolId,
  students,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schoolId: number;
  students: BoardStudentOption[];
  editing?: BoardResult | null;
  onSaved: () => void | Promise<void>;
}) {
  const currentYear = new Date().getFullYear();
  const [studentId, setStudentId] = useState("");
  const [boardName, setBoardName] = useState(BOARDS[0]);
  const [boardLevel, setBoardLevel] = useState<BoardLevel>("CLASS_10");
  const [stream, setStream] = useState("");
  const [examYear, setExamYear] = useState(String(currentYear));
  const [rollNumber, setRollNumber] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [resultStatus, setResultStatus] = useState<BoardResultStatus>("PASS");
  const [cgpa, setCgpa] = useState("");
  const [declaredAt, setDeclaredAt] = useState("");
  const [remarks, setRemarks] = useState("");
  const [certificateUrl, setCertificateUrl] = useState("");
  const [publish, setPublish] = useState(true);
  const [rows, setRows] = useState<SubjectRow[]>(DEFAULT_SUBJECTS.CLASS_10);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setStudentId(String(editing.studentId));
      setBoardName(editing.boardName);
      setBoardLevel(editing.boardLevel);
      setStream(editing.stream ?? "");
      setExamYear(String(editing.examYear));
      setRollNumber(editing.rollNumber);
      setRegistrationNumber(editing.registrationNumber ?? "");
      setResultStatus(editing.resultStatus);
      setCgpa(editing.cgpa == null ? "" : String(editing.cgpa));
      setDeclaredAt(editing.declaredAt ? editing.declaredAt.slice(0, 10) : "");
      setRemarks(editing.remarks ?? "");
      setCertificateUrl(editing.certificateUrl ?? "");
      setPublish(Boolean(editing.publishedAt));
      setRows(toRows(editing));
      return;
    }
    setStudentId(students[0] ? String(students[0].id) : "");
    setBoardName(BOARDS[0]);
    setBoardLevel("CLASS_10");
    setStream("");
    setExamYear(String(currentYear));
    setRollNumber("");
    setRegistrationNumber("");
    setResultStatus("PASS");
    setCgpa("");
    setDeclaredAt("");
    setRemarks("");
    setCertificateUrl("");
    setPublish(true);
    setRows(DEFAULT_SUBJECTS.CLASS_10);
  }, [open, editing, students, currentYear]);

  const totals = useMemo(() => {
    const max = rows.reduce((sum, r) => sum + (Number(r.maxMarks) || 0), 0);
    const got = rows.reduce((sum, r) => sum + (Number(r.obtainedMarks) || 0), 0);
    const percentage = pct(got, max);
    return { max, got, percentage, grade: gradeFor(percentage) };
  }, [rows]);

  const invalidRow = rows.some(
    (r) =>
      r.subjectName.trim() !== "" &&
      Number(r.obtainedMarks || 0) > Number(r.maxMarks || 0),
  );
  const filled = rows.filter((r) => r.subjectName.trim() && r.maxMarks);
  const canSave =
    Boolean(studentId) && Boolean(rollNumber.trim()) && filled.length > 0 && !invalidRow;

  function patchRow(index: number, patch: Partial<SubjectRow>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function save() {
    setBusy(true);
    try {
      await apiPost("/exams/board-results", {
        schoolId,
        studentId: Number(studentId),
        boardName,
        boardLevel,
        stream: stream || null,
        examYear: Number(examYear),
        rollNumber: rollNumber.trim(),
        registrationNumber: registrationNumber.trim() || null,
        subjects: filled.map((r) => ({
          subjectCode: r.subjectCode.trim() || r.subjectName.trim().slice(0, 8).toUpperCase(),
          subjectName: r.subjectName.trim(),
          maxMarks: Number(r.maxMarks),
          obtainedMarks: Number(r.obtainedMarks || 0),
          grade: r.grade.trim() || null,
        })),
        cgpa: cgpa.trim() ? Number(cgpa) : null,
        resultStatus,
        certificateUrl: certificateUrl.trim() || null,
        remarks: remarks.trim() || null,
        declaredAt: declaredAt || null,
        publish,
      });
      toast.add({ title: "Board result saved", type: "success" });
      onOpenChange(false);
      await onSaved();
    } catch (e) {
      toast.add({
        title: e instanceof ApiError ? e.message : "Could not save board result",
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit board result" : "Record board result"}</DialogTitle>
          <DialogDescription>
            Enter the marksheet as the board declared it. Total, percentage and division
            are computed from the subject rows.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="board-student">Student</Label>
            <NativeSelect
              id="board-student"
              value={studentId}
              disabled={Boolean(editing)}
              onChange={(e) => setStudentId(e.target.value)}
            >
              <option value="">Select student</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {s.className ? ` · ${s.className}` : ""}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="board-name">Board</Label>
            <NativeSelect
              id="board-name"
              value={boardName}
              onChange={(e) => setBoardName(e.target.value)}
            >
              {BOARDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="board-level">Level</Label>
            <NativeSelect
              id="board-level"
              value={boardLevel}
              onChange={(e) => {
                const next = e.target.value as BoardLevel;
                setBoardLevel(next);
                if (!editing) setRows(DEFAULT_SUBJECTS[next]);
              }}
            >
              <option value="CLASS_10">{BOARD_LEVEL_LABEL.CLASS_10}</option>
              <option value="CLASS_12">{BOARD_LEVEL_LABEL.CLASS_12}</option>
            </NativeSelect>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="board-year">Exam year</Label>
            <Input
              id="board-year"
              inputMode="numeric"
              value={examYear}
              onChange={(e) => setExamYear(e.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="board-stream">Stream</Label>
            <NativeSelect
              id="board-stream"
              value={stream}
              onChange={(e) => setStream(e.target.value)}
            >
              {STREAMS.map((s) => (
                <option key={s || "none"} value={s}>
                  {s || "Not applicable"}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="board-roll">Board roll no.</Label>
            <Input
              id="board-roll"
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              placeholder="e.g. 21453091"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="board-reg">Registration no.</Label>
            <Input
              id="board-reg"
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
              placeholder="Optional"
            />
          </div>
        </div>

        <div className="rounded-lg border border-border">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
            <p className="text-sm font-medium">Subjects</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRows((prev) => [...prev, emptyRow()])}
            >
              <Plus />
              Add subject
            </Button>
          </div>
          <div className="divide-y divide-border">
            {rows.map((row, i) => {
              const over =
                Number(row.obtainedMarks || 0) > Number(row.maxMarks || 0) &&
                row.subjectName.trim() !== "";
              return (
                <div
                  key={i}
                  className="grid grid-cols-2 gap-2 p-2 sm:grid-cols-[5rem_minmax(0,1fr)_4.5rem_4.5rem_4rem_auto]"
                >
                  <Input
                    aria-label="Subject code"
                    placeholder="Code"
                    value={row.subjectCode}
                    onChange={(e) => patchRow(i, { subjectCode: e.target.value })}
                  />
                  <Input
                    aria-label="Subject name"
                    placeholder="Subject"
                    className="col-span-2 sm:col-span-1"
                    value={row.subjectName}
                    onChange={(e) => patchRow(i, { subjectName: e.target.value })}
                  />
                  <Input
                    aria-label="Maximum marks"
                    inputMode="numeric"
                    placeholder="Max"
                    value={row.maxMarks}
                    onChange={(e) => patchRow(i, { maxMarks: e.target.value })}
                  />
                  <Input
                    aria-label="Obtained marks"
                    inputMode="numeric"
                    placeholder="Got"
                    aria-invalid={over}
                    value={row.obtainedMarks}
                    onChange={(e) => patchRow(i, { obtainedMarks: e.target.value })}
                  />
                  <Input
                    aria-label="Grade"
                    placeholder="Grade"
                    value={row.grade}
                    onChange={(e) => patchRow(i, { grade: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${row.subjectName || "subject"}`}
                    onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-3 py-2 text-sm">
            <span className="tabular-nums">
              {totals.got} / {totals.max} marks
            </span>
            <span className="tabular-nums text-muted-foreground">
              {totals.percentage}% · {totals.grade} ·{" "}
              {resultStatus === "PASS" ? divisionFor(totals.percentage) : "—"}
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="board-status">Result status</Label>
            <NativeSelect
              id="board-status"
              value={resultStatus}
              onChange={(e) => setResultStatus(e.target.value as BoardResultStatus)}
            >
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="board-cgpa">CGPA</Label>
            <Input
              id="board-cgpa"
              inputMode="decimal"
              placeholder="Optional, 0–10"
              value={cgpa}
              onChange={(e) => setCgpa(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="board-declared">Declared on</Label>
            <Input
              id="board-declared"
              type="date"
              value={declaredAt}
              onChange={(e) => setDeclaredAt(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="board-cert">Marksheet URL</Label>
            <Input
              id="board-cert"
              placeholder="https://…"
              value={certificateUrl}
              onChange={(e) => setCertificateUrl(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="board-remarks">Remarks</Label>
            <Input
              id="board-remarks"
              placeholder="Optional note shown to the family"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={publish}
              onChange={(e) => setPublish(e.target.checked)}
            />
            Publish to the student and parent portal
          </label>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!canSave || busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save board result"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
