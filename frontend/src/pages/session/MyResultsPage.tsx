import { useEffect, useMemo, useState } from "react";
import {
  Award,
  CalendarCheck,
  GraduationCap,
  Landmark,
  Printer,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScoreRing } from "@/components/results/score-ring";
import { GradeBadge } from "@/components/results/grade-badge";
import { TermResultCard } from "@/components/results/term-result-card";
import { BoardResultCard } from "@/components/results/board-result-card";
import {
  BOARD_LEVEL_SHORT,
  cgpaFromTerms,
  gradeTone,
  groupResultsByTerm,
  overallFromTerms,
  type BoardResult,
  type ExamResultRow,
} from "@/lib/results";

type PortalChild = {
  student: {
    id: number;
    firstName: string;
    lastName: string;
    enrollments: Array<{
      id: number;
      rollNumber?: string;
      class?: { className: string } | null;
      section?: { sectionName: string } | null;
    }>;
  };
};

type PortalHome = {
  role: "PARENT" | "STUDENT" | "STAFF";
  student?: { id: number; firstName: string; lastName: string };
  enrollment?: {
    id: number;
    rollNumber?: string;
    class?: { className: string } | null;
    section?: { sectionName: string } | null;
  } | null;
  children?: PortalChild[];
  results?: Array<ExamResultRow & { submission?: { studentEnrollmentId?: number } | null }>;
  boardResults?: BoardResult[];
};

type Subject = {
  studentId: number;
  name: string;
  enrollmentIds: number[];
  classLabel: string;
  rollNumber?: string;
};

/**
 * The family-facing results view, for both a student and a parent.
 *
 * Both roles read the same `/portal/home` payload; the only difference is that a
 * parent may have several children, so the page resolves a list of "subjects" and lets
 * them switch. Term results are rolled up client-side from the flat per-paper rows.
 */
export function MyResultsPage() {
  const [data, setData] = useState<PortalHome | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeStudentId, setActiveStudentId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<PortalHome>("/portal/home")
      .then((d) => {
        if (cancelled) return;
        setData(d);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const subjects = useMemo<Subject[]>(() => {
    if (!data) return [];
    if (data.children?.length) {
      return data.children.map((child) => {
        const enrollment = child.student.enrollments[0];
        return {
          studentId: child.student.id,
          name: `${child.student.firstName} ${child.student.lastName}`.trim(),
          enrollmentIds: child.student.enrollments.map((e) => e.id),
          classLabel: enrollment?.class?.className
            ? `${enrollment.class.className}${enrollment.section ? ` · ${enrollment.section.sectionName}` : ""}`
            : "No active class",
          rollNumber: enrollment?.rollNumber,
        };
      });
    }
    if (data.student) {
      return [
        {
          studentId: data.student.id,
          name: `${data.student.firstName} ${data.student.lastName}`.trim(),
          enrollmentIds: data.enrollment ? [data.enrollment.id] : [],
          classLabel: data.enrollment?.class?.className
            ? `${data.enrollment.class.className}${data.enrollment.section ? ` · ${data.enrollment.section.sectionName}` : ""}`
            : "No active class",
          rollNumber: data.enrollment?.rollNumber,
        },
      ];
    }
    return [];
  }, [data]);

  const active = subjects.find((s) => s.studentId === activeStudentId) ?? subjects[0];

  const terms = useMemo(() => {
    if (!data?.results || !active) return [];
    const mine = data.results.filter((row) => {
      const enrollmentId = row.submission?.studentEnrollmentId;
      // A student payload carries only their own rows and no enrollment id to match on.
      if (enrollmentId == null) return true;
      return active.enrollmentIds.includes(enrollmentId);
    });
    return groupResultsByTerm(mine);
  }, [data, active]);

  const boardResults = useMemo(
    () => (data?.boardResults ?? []).filter((b) => !active || b.studentId === active.studentId),
    [data, active],
  );

  const overall = overallFromTerms(terms);
  const cgpa = cgpaFromTerms(terms);
  const bestTerm = terms.reduce<null | (typeof terms)[number]>(
    (best, term) => (best == null || term.percentage > best.percentage ? term : best),
    null,
  );

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader icon={Award} title="Results" description="Term results and board marksheets." />
        <div className="flex items-center gap-5 rounded-xl border border-border bg-card p-5">
          <Skeleton className="size-24 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-5 w-24" />
          </div>
        </div>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
    );
  }

  if (!active) {
    return (
      <div>
        <PageHeader icon={Award} title="Results" description="Term results and board marksheets." />
        <PageEmpty
          icon={GraduationCap}
          title="No student linked to this account"
          description="Results appear here once the school links a student record to your login."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 print:gap-3">
      <PageHeader
        icon={Award}
        title="Results"
        description="Term-wise school results and board marksheets, as published."
        actions={
          terms.length || boardResults.length ? (
            <Button variant="outline" onClick={() => window.print()} className="print:hidden">
              <Printer />
              <span className="hidden sm:inline">Print report card</span>
              <span className="sm:hidden">Print</span>
            </Button>
          ) : null
        }
      />

      {subjects.length > 1 ? (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 print:hidden">
          {subjects.map((subject) => {
            const isActive = subject.studentId === active.studentId;
            return (
              <button
                key={subject.studentId}
                type="button"
                onClick={() => setActiveStudentId(subject.studentId)}
                aria-pressed={isActive}
                className={`shrink-0 rounded-lg border px-3 py-2 text-left transition-colors ${
                  isActive
                    ? "border-primary/40 bg-primary/10 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/50"
                }`}
              >
                <span className="block text-sm font-medium">{subject.name}</span>
                <span className="block text-xs">{subject.classLabel}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="flex flex-wrap items-center gap-4 bg-gradient-to-br from-primary/8 to-transparent p-5 sm:gap-6">
          <ScoreRing
            percentage={overall.percentage}
            tone={gradeTone(overall.grade)}
            size="lg"
            caption="overall"
            label={`Overall ${overall.percentage}%`}
          />
          <div className="min-w-0 flex-1">
            <p className="font-heading text-lg font-semibold tracking-tight">{active.name}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {active.classLabel}
              {active.rollNumber ? ` · Roll ${active.rollNumber}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <GradeBadge grade={overall.grade} />
              <span className="text-sm tabular-nums text-muted-foreground">
                {overall.obtained} / {overall.total} marks
              </span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
          <StatCard
            icon={TrendingUp}
            tone="primary"
            label="Terms published"
            value={terms.length}
            className="rounded-none border-0 bg-card"
          />
          <StatCard
            icon={Sparkles}
            tone="info"
            label="CGPA"
            value={cgpa == null ? "—" : cgpa.toFixed(2)}
            className="rounded-none border-0 bg-card"
          />
          <StatCard
            icon={CalendarCheck}
            tone="success"
            label="Best term"
            value={bestTerm ? `${Math.round(bestTerm.percentage)}%` : "—"}
            className="rounded-none border-0 bg-card"
          />
          <StatCard
            icon={Landmark}
            tone="warning"
            label="Board results"
            value={boardResults.length}
            className="rounded-none border-0 bg-card"
          />
        </div>
      </section>

      <Tabs defaultValue="terms" className="gap-5">
        <TabsList className="w-full print:hidden sm:w-fit">
          <TabsTrigger value="terms">Term results</TabsTrigger>
          <TabsTrigger value="board">
            Board (10th / 12th)
            {boardResults.length ? (
              <span className="ml-1 rounded-full bg-primary/15 px-1.5 text-xs tabular-nums text-primary">
                {boardResults.length}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="terms" className="space-y-3">
          {terms.length ? (
            terms.map((term, i) => <TermResultCard key={term.key} term={term} index={i} />)
          ) : (
            <PageEmpty
              icon={Award}
              title="No results published yet"
              description="Term results appear here as soon as the school publishes each exam."
            />
          )}
        </TabsContent>

        <TabsContent value="board" className="space-y-3">
          {boardResults.length ? (
            boardResults.map((result) => <BoardResultCard key={result.id} result={result} />)
          ) : (
            <PageEmpty
              icon={Landmark}
              title="No board result on record"
              description={`${BOARD_LEVEL_SHORT.CLASS_10} and ${BOARD_LEVEL_SHORT.CLASS_12} marksheets appear here once the board declares them and the school records the result.`}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
