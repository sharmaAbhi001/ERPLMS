import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Award, ClipboardList, FilePlus2, Plus, Save, Send, Users } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { FormField } from "@/components/form-field";
import {
  FieldGrid,
  FormDialog,
  PageStack,
  PersonCell,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge } from "@/components/status-badge";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import type { SessionCtx } from "./session-ctx";
import type { ClassOption, StudentRow } from "./students-types";
import { sessionEnrollment } from "./students-types";

type Exam = {
  id: number;
  examName: string;
  examCode: string;
  examStatus: string;
  examDate?: string;
  termId?: number | null;
  term?: { id: number; termName: string } | null;
  class: { id: number; className: string };
  examPapers: Array<{
    id: number;
    paperName: string;
    totalMarks: number;
    passingMarks: number;
  }>;
};

type Term = { id: number; termName: string; termCode: string };

function examStatusTone(status: string) {
  if (status === "PUBLISHED") return "success" as const;
  if (status === "CANCELLED") return "danger" as const;
  return "muted" as const;
}

export function ExamsWorkspacePage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  // Publishing releases a whole class's results to families: coordinator/admin only.
  const canPublish = useAuth().hasPermission("school.exams.manage");
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    examName: "",
    examCode: "",
    classId: "",
    termId: "",
    examDate: new Date().toISOString().slice(0, 10),
  });
  const [paper, setPaper] = useState({
    examId: "",
    paperName: "Paper 1",
    paperCode: "P1",
    totalMarks: "100",
    passingMarks: "33",
  });
  const [marksPaperId, setMarksPaperId] = useState("");
  const [marks, setMarks] = useState<Record<number, string>>({});

  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [paperOpen, setPaperOpen] = useState(false);

  const load = useCallback(async () => {
    const [e, c, t, s] = await Promise.all([
      apiGet<Exam[]>(`/exams?schoolId=${schoolId}&academicYearId=${academicYearId}`),
      apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`),
      apiGet<Term[]>(`/academics/terms?academicYearId=${academicYearId}`).catch(() => []),
      apiGet<StudentRow[]>(`/students?schoolId=${schoolId}&academicYearId=${academicYearId}`),
    ]);
    setExams(e);
    setClasses(c);
    setTerms(t);
    setStudents(s);
    setForm((f) => ({
      ...f,
      classId: f.classId || (c[0] ? String(c[0].id) : ""),
      termId: f.termId || (t[0] ? String(t[0].id) : ""),
    }));
  }, [schoolId, academicYearId]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [load]);

  const selectedExam = exams.find((e) =>
    e.examPapers.some((p) => String(p.id) === marksPaperId),
  );
  const paperMeta = selectedExam?.examPapers.find((p) => String(p.id) === marksPaperId);
  const classStudents = useMemo(
    () =>
      students.filter((st) => {
        const en = sessionEnrollment(st, academicYearId);
        return selectedExam != null && en != null && en.class.id === selectedExam.class.id;
      }),
    [students, academicYearId, selectedExam],
  );

  async function createExam(): Promise<boolean> {
    setBusy(true);
    try {
      await apiPost("/exams", {
        schoolId,
        academicYearId,
        classId: Number(form.classId),
        termId: form.termId ? Number(form.termId) : null,
        examName: form.examName,
        examCode: form.examCode,
        examDate: form.examDate,
      });
      toast.add({ title: "Exam created", type: "success" });
      setForm((f) => ({ ...f, examName: "", examCode: "" }));
      await load();
      return true;
    } catch (e) {
      toast.add({
        title: e instanceof ApiError ? e.message : "Could not create exam",
        type: "error",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addPaper(): Promise<boolean> {
    setBusy(true);
    try {
      await apiPost("/exams/papers", {
        examId: Number(paper.examId),
        paperName: paper.paperName,
        paperCode: paper.paperCode,
        paperDate: form.examDate,
        paperDuration: 180,
        totalMarks: Number(paper.totalMarks),
        passingMarks: Number(paper.passingMarks),
      });
      toast.add({ title: "Paper added", type: "success" });
      await load();
      return true;
    } catch (e) {
      toast.add({
        title: e instanceof ApiError ? e.message : "Could not add paper",
        type: "error",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveMarks() {
    setBusy(true);
    try {
      await apiPost("/exams/marks", {
        examPaperId: Number(marksPaperId),
        marks: classStudents.flatMap((st) => {
          const en = sessionEnrollment(st, academicYearId);
          if (!en) return [];
          const raw = marks[en.id];
          if (raw == null || String(raw).trim() === "") return [];
          const obtained = Number(raw);
          if (!Number.isFinite(obtained)) return [];
          return [{ studentEnrollmentId: en.id, obtainedMarks: obtained }];
        }),
      });
      toast.add({ title: "Marks saved", type: "success" });
    } catch (e) {
      toast.add({
        title: e instanceof ApiError ? e.message : "Could not save marks",
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!selectedExam) return;
    setBusy(true);
    try {
      await apiPost("/exams/publish", { examId: selectedExam.id });
      toast.add({
        title: "Results published to the portal",
        type: "success",
      });
      await load();
    } catch (e) {
      toast.add({
        title: e instanceof ApiError ? e.message : "Could not publish",
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  const canCreate = Boolean(form.examName.trim() && form.examCode.trim() && form.classId);

  const markStats = useMemo(() => {
    if (!paperMeta) return null;
    let entered = 0;
    let passed = 0;
    let sum = 0;
    for (const st of classStudents) {
      const en = sessionEnrollment(st, academicYearId);
      const raw = en ? marks[en.id] : undefined;
      if (raw == null || String(raw).trim() === "" || !Number.isFinite(Number(raw))) continue;
      entered += 1;
      sum += Number(raw);
      if (Number(raw) >= paperMeta.passingMarks) passed += 1;
    }
    return { entered, passed, avg: entered ? Math.round((sum / entered) * 10) / 10 : 0 };
  }, [paperMeta, classStudents, marks, academicYearId]);

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.exams}
        title="Exams & marks"
        description="Create term exams, add papers, enter marks and publish results to parents."
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link to="../results" />}>
              <Award data-icon="inline-start" />
              Result sheets
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus data-icon="inline-start" />
              Create exam
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <TableCard
          title="Exams"
          description={`${exams.length} this session`}
          className="h-fit"
          actions={
            <Button
              size="sm"
              variant="outline"
              disabled={!exams.length}
              onClick={() => {
                setPaper((p) => ({ ...p, examId: p.examId || String(exams[0]?.id ?? "") }));
                setPaperOpen(true);
              }}
            >
              <FilePlus2 data-icon="inline-start" />
              Add paper
            </Button>
          }
        >
          {loading ? (
            <div className="space-y-3 p-5" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : !exams.length ? (
            <TableEmpty
              icon={ClipboardList}
              title="No exams yet"
              description="Create the first exam for a class, then add its papers."
              action={
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus data-icon="inline-start" />
                  Create exam
                </Button>
              }
            />
          ) : (
            <ul className="max-h-[36rem] divide-y divide-border overflow-y-auto">
              {exams.map((exam) => {
                const active = selectedExam?.id === exam.id;
                return (
                  <li key={exam.id} className={cn("px-5 py-4", active && "bg-primary/5")}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{exam.examName}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {exam.class.className} · {exam.term?.termName ?? "No term"}
                          {exam.examDate ? ` · ${formatDate(exam.examDate)}` : ""}
                        </p>
                      </div>
                      <StatusBadge tone={examStatusTone(exam.examStatus)}>
                        {exam.examStatus.toLowerCase()}
                      </StatusBadge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {exam.examPapers.map((p) => {
                        const selected = String(p.id) === marksPaperId;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setMarksPaperId(String(p.id));
                              setMarks({});
                            }}
                            className={cn(
                              "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                              selected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                            )}
                          >
                            {p.paperName} · {p.totalMarks}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setPaper((x) => ({ ...x, examId: String(exam.id) }));
                          setPaperOpen(true);
                        }}
                        className="rounded-full border border-dashed border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:border-primary/40 hover:text-primary"
                      >
                        + Paper
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </TableCard>

        <TableCard
          title={paperMeta && selectedExam ? `${selectedExam.examName} · ${paperMeta.paperName}` : "Enter marks"}
          description={
            paperMeta && selectedExam
              ? `${selectedExam.class.className} · out of ${paperMeta.totalMarks}, pass mark ${paperMeta.passingMarks}`
              : "Pick a paper from the exam list to enter marks for the whole class."
          }
          className="h-fit"
          actions={
            selectedExam && canPublish ? (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void publish()}>
                <Send data-icon="inline-start" />
                Publish results
              </Button>
            ) : undefined
          }
          toolbar={
            paperMeta && markStats && classStudents.length ? (
              <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                <span className="text-muted-foreground">
                  Entered <strong className="text-foreground tabular-nums">{markStats.entered}</strong> /{" "}
                  {classStudents.length}
                </span>
                <span className="text-muted-foreground">
                  Passed <strong className="text-success-foreground tabular-nums">{markStats.passed}</strong>
                </span>
                <span className="text-muted-foreground">
                  Average <strong className="text-foreground tabular-nums">{markStats.avg}</strong>
                </span>
              </div>
            ) : undefined
          }
          footer={
            paperMeta && classStudents.length ? (
              <>
                <span>Leave a box empty to skip that student.</span>
                <Button size="sm" disabled={busy} onClick={() => void saveMarks()}>
                  {busy ? <Spinner data-icon="inline-start" /> : <Save data-icon="inline-start" />}
                  Save marks
                </Button>
              </>
            ) : undefined
          }
        >
          {loading ? (
            <TableSkeleton rows={6} cols={3} avatar />
          ) : !paperMeta ? (
            <TableEmpty icon={Award} title="Select a paper" description="Click a paper chip on the left to start entering marks." />
          ) : !classStudents.length ? (
            <TableEmpty
              icon={Users}
              title="No students enrolled in this class"
              description="Admit students into the exam's class before entering marks."
            />
          ) : (
            <ul className="divide-y divide-border">
              {classStudents.map((st) => {
                const en = sessionEnrollment(st, academicYearId);
                if (!en) return null;
                const raw = marks[en.id] ?? "";
                const has = raw !== "" && Number.isFinite(Number(raw));
                const over = has && Number(raw) > paperMeta.totalMarks;
                const pass = has && !over && Number(raw) >= paperMeta.passingMarks;
                return (
                  <li key={st.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <PersonCell name={`${st.firstName} ${st.lastName}`.trim()} sub={`Roll ${en.rollNumber}`} />
                    <div className="flex items-center gap-3">
                      {has ? (
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-medium",
                            over
                              ? "bg-destructive-soft text-destructive"
                              : pass
                                ? "bg-success-soft text-success-foreground"
                                : "bg-warning-soft text-warning-foreground",
                          )}
                        >
                          {over ? "Too high" : pass ? "Pass" : "Below pass"}
                        </span>
                      ) : null}
                      <div className="relative">
                        <Input
                          className="h-9 w-24 pr-10 text-right tabular-nums"
                          inputMode="decimal"
                          aria-label={`Marks for ${st.firstName} ${st.lastName}`}
                          aria-invalid={over}
                          value={raw}
                          onChange={(e) => setMarks((m) => ({ ...m, [en.id]: e.target.value }))}
                          placeholder="—"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
                          /{paperMeta.totalMarks}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </TableCard>
      </div>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create exam"
        description="An exam belongs to one class. Linking it to a term puts it in that term on the report card."
        submitLabel="Create exam"
        saving={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreate) return;
          if (await createExam()) setCreateOpen(false);
        }}
      >
        <FieldGrid>
          <FormField label="Exam name" className="sm:col-span-2">
            <Input
              placeholder="e.g. Term 1 Mid-term"
              value={form.examName}
              onChange={(e) => setForm({ ...form, examName: e.target.value })}
              required
            />
          </FormField>
          <FormField label="Code">
            <Input
              placeholder="T1MID"
              value={form.examCode}
              onChange={(e) => setForm({ ...form, examCode: e.target.value })}
              required
            />
          </FormField>
          <FormField label="Exam date">
            <DatePicker value={form.examDate} onChange={(examDate) => setForm({ ...form, examDate })} />
          </FormField>
          <FormField label="Class">
            <NativeSelect
              className="w-full"
              value={form.classId}
              onChange={(e) => setForm({ ...form, classId: e.target.value })}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.className}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Term">
            <NativeSelect
              className="w-full"
              value={form.termId}
              onChange={(e) => setForm({ ...form, termId: e.target.value })}
            >
              <option value="">No term</option>
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.termName}
                </option>
              ))}
            </NativeSelect>
            {terms.length === 0 ? (
              <Link to="../academics/terms" className="text-xs text-primary hover:underline">
                Add terms first
              </Link>
            ) : null}
          </FormField>
        </FieldGrid>
      </FormDialog>

      <FormDialog
        open={paperOpen}
        onOpenChange={setPaperOpen}
        title="Add paper"
        description="A paper is one subject sitting of the exam, with its own total and pass mark."
        submitLabel="Add paper"
        saving={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!paper.examId) return;
          if (await addPaper()) setPaperOpen(false);
        }}
      >
        <FormField label="Exam">
          <NativeSelect
            className="w-full"
            value={paper.examId}
            onChange={(e) => setPaper({ ...paper, examId: e.target.value })}
          >
            <option value="">Select exam</option>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.examName} · {e.class.className}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FieldGrid>
          <FormField label="Paper name">
            <Input value={paper.paperName} onChange={(e) => setPaper({ ...paper, paperName: e.target.value })} />
          </FormField>
          <FormField label="Code">
            <Input value={paper.paperCode} onChange={(e) => setPaper({ ...paper, paperCode: e.target.value })} />
          </FormField>
          <FormField label="Total marks">
            <Input
              inputMode="numeric"
              value={paper.totalMarks}
              onChange={(e) => setPaper({ ...paper, totalMarks: e.target.value })}
            />
          </FormField>
          <FormField label="Passing marks">
            <Input
              inputMode="numeric"
              value={paper.passingMarks}
              onChange={(e) => setPaper({ ...paper, passingMarks: e.target.value })}
            />
          </FormField>
        </FieldGrid>
      </FormDialog>
    </PageStack>
  );
}
