import { useSay } from "@/lib/words";
import { classAndSection } from "@/lib/class-name";
import { useOutletContext } from "react-router-dom";
import { ChildPicker, useChild } from "@/components/portal/child";
import { LoadError } from "@/components/portal/portal-kit";
import type { SessionCtx } from "./session-ctx";
import { useEffect, useMemo, useState } from "react";
import {
  Award,
  GraduationCap,
  Landmark,
  Printer,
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
  const w = useSay();
  const [data, setData] = useState<PortalHome | null>(null);
  const [loading, setLoading] = useState(true);
  const { portal } = useOutletContext<SessionCtx>();
  const [child, choose] = useChild(portal);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    apiGet<PortalHome>("/portal/home")
      .then((d) => {
        if (cancelled) return;
        setData(d);
      })
      .catch(() => {
        if (cancelled) return;
        setData(null);
        setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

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
            ? classAndSection(enrollment.class.className, enrollment.section?.sectionName)
            : "",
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
            ? classAndSection(data.enrollment.class.className, data.enrollment.section?.sectionName)
            : "",
          rollNumber: data.enrollment?.rollNumber,
        },
      ];
    }
    return [];
  }, [data]);

  const active = subjects.find((s) => s.studentId === child?.studentId) ?? subjects[0];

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
        <PageHeader icon={Award} title={w("Results")} description={w("Exam marks and board marksheets.")} />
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

  if (failed) return <LoadError what={w("the results")} onRetry={() => setAttempt((n) => n + 1)} />;

  if (!active) {
    return (
      <div>
        <PageHeader icon={Award} title={w("Results")} description={w("Exam marks and board marksheets.")} />
        <PageEmpty
          icon={GraduationCap}
          title={w("No student is linked to this login")}
          description={w("Ask the school office to link your child to your account.")}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 print:gap-3">
      <PageHeader
        icon={Award}
        title={w("Results")}
        description={w("Exam marks and board marksheets.")}
        actions={
          terms.length || boardResults.length ? (
            <Button variant="outline" onClick={() => window.print()} className="print:hidden">
              <Printer />
              <span className="hidden sm:inline">{w("Print report card")}</span>
              <span className="sm:hidden">{w("Print")}</span>
            </Button>
          ) : null
        }
      />

      <div className="print:hidden empty:hidden"><ChildPicker list={portal?.children ?? []} value={active.studentId} onChange={choose} /></div>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-4 bg-gradient-to-br from-primary/8 to-transparent p-5 sm:gap-6">
          <ScoreRing
            percentage={overall.percentage}
            tone={gradeTone(overall.grade)}
            size="lg"
            caption={w("overall")}
            label={w("Overall {{percent}}%", { percent: overall.percentage })}
          />
          <div className="min-w-0 flex-1">
            <p className="font-heading text-lg font-semibold tracking-tight">{active.name}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {[active.classLabel || w("No class this year"), active.rollNumber ? w("Roll {{roll}}", { roll: active.rollNumber }) : null].filter(Boolean).join(", ")}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <GradeBadge grade={overall.grade} />
              <span className="text-sm tabular-nums text-muted-foreground">
                {w("{{got}} / {{total}} marks", { got: overall.obtained, total: overall.total })}
              </span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
          <StatCard
            label={w("Terms published")}
            value={terms.length}
            className="rounded-none border-0 bg-card"
          />
          <StatCard
            label={w("CGPA")}
            value={cgpa == null ? "—" : cgpa.toFixed(2)}
            className="rounded-none border-0 bg-card"
          />
          <StatCard
            label={w("Best term")}
            value={bestTerm ? `${Math.round(bestTerm.percentage)}%` : "—"}
            className="rounded-none border-0 bg-card"
          />
          <StatCard
            label={w("Board results")}
            value={boardResults.length}
            className="rounded-none border-0 bg-card"
          />
        </div>
      </section>

      <Tabs defaultValue="terms" className="gap-5">
        <TabsList className="w-full print:hidden sm:w-fit">
          <TabsTrigger value="terms">{w("Term results")}</TabsTrigger>
          <TabsTrigger value="board">
            {w("Board (10th / 12th)")}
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
              title={w("No results published yet")}
              description={w("Marks appear here as soon as the school publishes an exam.")}
            />
          )}
        </TabsContent>

        <TabsContent value="board" className="space-y-3">
          {boardResults.length ? (
            boardResults.map((result) => <BoardResultCard key={result.id} result={result} />)
          ) : (
            <PageEmpty
              icon={Landmark}
              title={w("No board result yet")}
              description={w("Class 10 and 12 board marksheets appear here once the school adds them.")}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
