import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Award,
  ClipboardList,
  EyeOff,
  Landmark,
  Pencil,
  Percent,
  Plus,
  Send,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { apiDelete, apiGet, apiPatch, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PageStack, PersonCell, TableCard, TableEmpty, TableSkeleton } from "@/components/data-kit";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { GradeBadge } from "@/components/results/grade-badge";
import { BoardResultCard } from "@/components/results/board-result-card";
import {
  BoardResultDialog,
  type BoardStudentOption,
} from "@/components/results/board-result-dialog";
import {
  BOARD_LEVEL_SHORT,
  gradeFor,
  pct,
  type BoardLevel,
  type BoardResult,
} from "@/lib/results";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "./session-ctx";
import type { ClassOption, StudentRow } from "./students-types";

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

type PaperDetail = {
  id: number;
  paperName: string;
  totalMarks: number;
  passingMarks: number;
  exam: { id: number; examName: string };
  submissions: Array<{
    id: number;
    studentEnrollmentId: number;
    examResult: { obtainedMarks: string; grade?: string | null } | null;
    studentEnrollment: {
      id: number;
      rollNumber: string;
      student: { id: number; firstName: string; lastName: string };
    };
  }>;
};

type SheetColumn = { paperId: number; label: string; total: number; passing: number };

type SheetRow = {
  enrollmentId: number;
  studentName: string;
  rollNumber: string;
  scores: Record<number, number | null>;
  obtained: number;
  total: number;
  percentage: number;
  grade: string;
  failedPapers: number;
  rank: number;
};

/**
 * Staff-side results desk.
 *
 * Two very different jobs share this page because they answer the same question for a
 * school office: the term-wise **class result sheet** built from the in-school exam
 * engine, and the **board register** of Class 10 / 12 marksheets that arrive from
 * outside it.
 */
export function ResultsPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();

  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classId, setClassId] = useState("");
  const [termId, setTermId] = useState("all");
  const [papers, setPapers] = useState<PaperDetail[]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);

  const [boardResults, setBoardResults] = useState<BoardResult[]>([]);
  const [boardLevel, setBoardLevel] = useState<"all" | BoardLevel>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BoardResult | null>(null);

  const loadBoardResults = useCallback(async () => {
    const rows = await apiGet<BoardResult[]>(`/exams/board-results?schoolId=${schoolId}`);
    setBoardResults(rows);
  }, [schoolId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiGet<Exam[]>(`/exams?schoolId=${schoolId}&academicYearId=${academicYearId}`),
      apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`),
      apiGet<Term[]>(`/academics/terms?academicYearId=${academicYearId}`).catch(() => []),
      apiGet<StudentRow[]>(`/students?schoolId=${schoolId}&academicYearId=${academicYearId}`),
    ])
      .then(([e, c, t, s]) => {
        if (cancelled) return;
        setExams(e);
        setClasses(c);
        setTerms(t);
        setStudents(s);
        setClassId((prev) => prev || (c[0] ? String(c[0].id) : ""));
      })
      .catch(() => undefined);
    void loadBoardResults().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [schoolId, academicYearId, loadBoardResults]);

  const scopedExams = useMemo(
    () =>
      exams.filter(
        (exam) =>
          String(exam.class.id) === classId &&
          (termId === "all" || String(exam.term?.id ?? exam.termId ?? "") === termId),
      ),
    [exams, classId, termId],
  );

  // Papers are fetched one by one because the API exposes a paper's whole submission
  // list but has no class-level result sheet endpoint. One request per paper is far
  // fewer than one per student, which is the alternative.
  useEffect(() => {
    const paperIds = scopedExams.flatMap((exam) => exam.examPapers.map((p) => p.id));
    if (!paperIds.length) {
      setPapers([]);
      return;
    }
    let cancelled = false;
    setSheetLoading(true);
    Promise.all(
      paperIds.map((id) =>
        apiGet<PaperDetail>(`/exams/papers/${id}`).catch(() => null),
      ),
    )
      .then((rows) => {
        if (cancelled) return;
        setPapers(rows.filter((r): r is PaperDetail => r != null));
      })
      .finally(() => {
        if (!cancelled) setSheetLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scopedExams]);

  const { columns, rows } = useMemo(() => {
    const cols: SheetColumn[] = papers.map((paper) => ({
      paperId: paper.id,
      label: `${paper.exam.examName} · ${paper.paperName}`,
      total: paper.totalMarks,
      passing: paper.passingMarks,
    }));

    const byEnrollment = new Map<number, SheetRow>();
    for (const paper of papers) {
      for (const submission of paper.submissions) {
        const enrollment = submission.studentEnrollment;
        let row = byEnrollment.get(enrollment.id);
        if (!row) {
          row = {
            enrollmentId: enrollment.id,
            studentName:
              `${enrollment.student.firstName} ${enrollment.student.lastName}`.trim(),
            rollNumber: enrollment.rollNumber,
            scores: {},
            obtained: 0,
            total: 0,
            percentage: 0,
            grade: "E",
            failedPapers: 0,
            rank: 0,
          };
          byEnrollment.set(enrollment.id, row);
        }
        const marks = submission.examResult
          ? Number(submission.examResult.obtainedMarks)
          : null;
        row.scores[paper.id] = marks;
        if (marks != null && Number.isFinite(marks)) {
          row.obtained += marks;
          row.total += paper.totalMarks;
          if (marks < paper.passingMarks) row.failedPapers += 1;
        }
      }
    }

    const list = Array.from(byEnrollment.values());
    for (const row of list) {
      row.percentage = pct(row.obtained, row.total);
      row.grade = gradeFor(row.percentage);
    }
    list.sort((a, b) => b.percentage - a.percentage || a.studentName.localeCompare(b.studentName));
    list.forEach((row, i) => {
      // Equal percentages share a rank, the way a merit list is normally read.
      row.rank = i > 0 && list[i - 1].percentage === row.percentage ? list[i - 1].rank : i + 1;
    });
    return { columns: cols, rows: list };
  }, [papers]);

  const graded = rows.filter((r) => r.total > 0);
  const classAverage = graded.length
    ? Math.round((graded.reduce((sum, r) => sum + r.percentage, 0) / graded.length) * 10) / 10
    : 0;
  const passCount = graded.filter((r) => r.failedPapers === 0).length;
  const passRate = graded.length ? Math.round((passCount / graded.length) * 100) : 0;

  const studentOptions = useMemo<BoardStudentOption[]>(
    () =>
      students.map((s) => ({
        id: s.id,
        label: `${s.firstName} ${s.lastName}`.trim(),
        className: s.enrollments.find((e) => e.academicYear?.id === academicYearId)?.class
          .className,
      })),
    [students, academicYearId],
  );

  const visibleBoardResults = useMemo(
    () =>
      boardResults.filter((r) => boardLevel === "all" || r.boardLevel === boardLevel),
    [boardResults, boardLevel],
  );

  async function togglePublish(result: BoardResult) {
    try {
      await apiPatch(`/exams/board-results/${result.id}/publish`, {
        publish: !result.publishedAt,
      });
      toast.add({
        title: result.publishedAt ? "Hidden from portal" : "Published to portal",
        type: "success",
      });
      await loadBoardResults();
    } catch (e) {
      toast.add({
        title: e instanceof ApiError ? e.message : "Could not update",
        type: "error",
      });
    }
  }

  async function removeResult(result: BoardResult) {
    if (
      !window.confirm(
        `Delete the ${BOARD_LEVEL_SHORT[result.boardLevel]} board result for ${
          result.student ? `${result.student.firstName} ${result.student.lastName}` : "this student"
        }?`,
      )
    ) {
      return;
    }
    try {
      await apiDelete(`/exams/board-results/${result.id}`);
      toast.add({ title: "Board result deleted", type: "success" });
      await loadBoardResults();
    } catch (e) {
      toast.add({
        title: e instanceof ApiError ? e.message : "Could not delete",
        type: "error",
      });
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={Award}
        title="Results"
        description="Term-wise class result sheets, and the Class 10 / 12 board register."
        actions={
          <Button variant="outline" nativeButton={false} render={<Link to="../exams" />}>
            <ClipboardList data-icon="inline-start" />
            Exams & marks
          </Button>
        }
      />

      <Tabs defaultValue="sheet" className="gap-5">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="sheet">Term result sheet</TabsTrigger>
          <TabsTrigger value="board">
            Board results
            {boardResults.length ? (
              <span className="ml-1 rounded-full bg-primary/15 px-1.5 text-xs tabular-nums text-primary">
                {boardResults.length}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sheet" className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard icon={Users} label="Students" value={graded.length} hint="With at least one mark" tone="primary" loading={sheetLoading} />
            <StatCard icon={ClipboardList} label="Papers" value={columns.length} tone="info" loading={sheetLoading} />
            <StatCard icon={Percent} label="Class average" value={`${classAverage}%`} tone="warning" loading={sheetLoading} />
            <StatCard
              icon={TrendingUp}
              label="Pass rate"
              value={`${passRate}%`}
              hint={`${passCount} of ${graded.length} passed every paper`}
              tone="success"
              loading={sheetLoading}
            />
          </div>

          <TableCard
            toolbar={
              <>
                <NativeSelect aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.className}
                    </option>
                  ))}
                </NativeSelect>
                <NativeSelect aria-label="Term" value={termId} onChange={(e) => setTermId(e.target.value)}>
                  <option value="all">All terms</option>
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.termName}
                    </option>
                  ))}
                </NativeSelect>
                <span className="ml-auto text-sm text-muted-foreground">Ranked by percentage · red marks are below pass</span>
              </>
            }
          >
          {sheetLoading ? (
            <TableSkeleton rows={6} cols={6} avatar />
          ) : rows.length ? (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-max border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/50 text-left text-xs tracking-wide text-muted-foreground uppercase">
                      <th className="sticky left-0 z-10 bg-muted px-3 py-2.5 font-medium">
                        Student
                      </th>
                      {columns.map((col) => (
                        <th
                          key={col.paperId}
                          className="px-3 py-2 text-right font-medium whitespace-nowrap"
                        >
                          <span className="block max-w-40 truncate">{col.label}</span>
                          <span className="block text-xs font-normal text-muted-foreground tabular-nums">
                            /{col.total} · pass {col.passing}
                          </span>
                        </th>
                      ))}
                      <th className="px-3 py-2 text-right font-medium">Total</th>
                      <th className="px-3 py-2 text-right font-medium">%</th>
                      <th className="px-3 py-2 text-right font-medium">Grade</th>
                      <th className="px-3 py-2 text-right font-medium">Rank</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.enrollmentId}
                        className="border-b border-border/60 last:border-0 hover:bg-muted/30"
                      >
                        <th
                          scope="row"
                          className="sticky left-0 z-10 bg-card px-3 py-2.5 text-left font-normal"
                        >
                          <span className="flex items-center gap-3">
                            <RankMedal rank={row.rank} />
                            <PersonCell name={row.studentName} sub={`Roll ${row.rollNumber}`} />
                          </span>
                        </th>
                        {columns.map((col) => {
                          const score = row.scores[col.paperId];
                          return (
                            <td
                              key={col.paperId}
                              className={cn(
                                "px-3 py-2 text-right tabular-nums",
                                score == null
                                  ? "text-muted-foreground"
                                  : score < col.passing && "text-destructive",
                              )}
                            >
                              {score == null ? "—" : score}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right tabular-nums">
                          {row.obtained}/{row.total}
                        </td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">
                          {row.percentage}%
                        </td>
                        <td className="px-3 py-2 text-right">
                          <GradeBadge grade={row.grade} />
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">#{row.rank}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <TableEmpty
              icon={Award}
              title="No marks entered for this selection"
              description="Create an exam, add its papers and enter marks in the Exams workspace; the sheet builds itself from there."
            />
          )}
          </TableCard>
        </TabsContent>

        <TabsContent value="board" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-border bg-card p-1">
              {(
                [
                  ["all", "All"],
                  ["CLASS_10", "Class 10"],
                  ["CLASS_12", "Class 12"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setBoardLevel(value)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    boardLevel === value
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus />
              Record board result
            </Button>
          </div>

          {visibleBoardResults.length ? (
            <div className="space-y-3">
              {visibleBoardResults.map((result) => (
                <BoardResultCard
                  key={result.id}
                  result={result}
                  actions={
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Edit board result"
                        onClick={() => {
                          setEditing(result);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={
                          result.publishedAt ? "Hide from portal" : "Publish to portal"
                        }
                        onClick={() => void togglePublish(result)}
                      >
                        {result.publishedAt ? <EyeOff /> : <Send />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Delete board result"
                        onClick={() => void removeResult(result)}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  }
                />
              ))}
            </div>
          ) : (
            <Card>
            <TableEmpty
              icon={Landmark}
              title="No board results recorded"
              description="Board results are declared outside this ERP. Record each Class 10 or Class 12 marksheet here and publish it to the family's portal."
              action={
                <Button
                  onClick={() => {
                    setEditing(null);
                    setDialogOpen(true);
                  }}
                >
                  <Plus />
                  Record board result
                </Button>
              }
            />
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <BoardResultDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        schoolId={schoolId}
        students={studentOptions}
        editing={editing}
        onSaved={loadBoardResults}
      />
    </PageStack>
  );
}

function RankMedal({ rank }: { rank: number }) {
  const tone =
    rank === 1
      ? "bg-warning-soft text-warning-foreground"
      : rank === 2
        ? "bg-muted text-foreground"
        : rank === 3
          ? "bg-destructive-soft/60 text-destructive"
          : "text-muted-foreground";
  return (
    <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums", tone)}>
      {rank}
    </span>
  );
}
