import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  Award,
  CalendarDays,
  ChevronRight,
  GraduationCap,
  IndianRupee,
  Landmark,
  Megaphone,
  Receipt,
  Wallet,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge, feeStatusTone } from "@/components/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { GradeBadge } from "@/components/results/grade-badge";
import { ScoreRing } from "@/components/results/score-ring";
import {
  BOARD_LEVEL_SHORT,
  gradeTone,
  groupResultsByTerm,
  num,
  overallFromTerms,
  type BoardResult,
  type ExamResultRow,
} from "@/lib/results";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { TodayCard, todayKey, useMyTimetable } from "@/pages/me/MyTimetablePage";
import type { SessionCtx } from "@/pages/session/session-ctx";

type Due = {
  periodKey: string;
  amountDue: string | number;
  amountPaid: string | number;
  status: string;
  studentEnrollmentId?: number;
};

type Notice = { id: number; title: string; body: string; createdAt?: string };

type PortalEnrollment = {
  id: number;
  rollNumber?: string;
  class?: { className: string } | null;
  section?: { sectionName: string } | null;
};

type PortalChild = {
  student: {
    id: number;
    firstName: string;
    lastName: string;
    enrollments: PortalEnrollment[];
  };
};

type PortalResultRow = ExamResultRow & {
  submission?: { studentEnrollmentId?: number } | null;
};

type PortalHome = {
  role?: string;
  student?: { id: number; firstName: string; lastName: string };
  enrollment?: PortalEnrollment | null;
  children?: PortalChild[];
  dues?: Due[];
  notices?: Notice[];
  results?: PortalResultRow[];
  boardResults?: BoardResult[];
  timetable?: {
    entries: Array<{
      id: number;
      dayOfWeek?: string | number;
      period?: { periodName?: string; startTime?: string } | null;
      subject?: { subjectName?: string } | null;
      teacher?: { firstName?: string; lastName?: string } | null;
    }>;
  } | null;
};

function money(value: number | string | null | undefined) {
  return Number(value ?? 0).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function initials(first?: string, last?: string) {
  return `${first?.[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase() || "S";
}

function duesTotals(dues: Due[]) {
  const due = dues.reduce((sum, d) => sum + num(d.amountDue), 0);
  const paid = dues.reduce((sum, d) => sum + num(d.amountPaid), 0);
  return { due, paid, outstanding: Math.max(0, due - paid) };
}

type TileTone = "primary" | "success" | "warning" | "info";

const TILE_TONE: Record<TileTone, string> = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success-soft text-success-foreground",
  warning: "bg-warning-soft text-warning-foreground",
  info: "bg-info-soft text-info-foreground",
};

/** Compact metric tile; the portal's whole first screen is built from these. */
function PortalTile({
  icon: Icon,
  label,
  value,
  hint,
  to,
  tone = "primary",
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  hint?: string;
  to?: string;
  tone?: TileTone;
}) {
  const body = (
    <>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", TILE_TONE[tone])}>
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="truncate text-xl font-semibold tabular-nums tracking-tight">{value}</p>
        {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {to ? <ChevronRight className="size-4 shrink-0 self-center text-muted-foreground" strokeWidth={1.75} /> : null}
    </>
  );

  const className = cn(
    "flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-colors",
    to && "hover:border-primary/30 hover:bg-muted/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
  );

  if (to) {
    return (
      <Link to={to} className={className}>
        {body}
      </Link>
    );
  }
  return <div className={className}>{body}</div>;
}

function QuickAction({
  icon: Icon,
  label,
  to,
}: {
  icon: LucideIcon;
  label: string;
  to: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-xs transition-colors hover:border-primary/30 hover:bg-muted/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4.5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
    </Link>
  );
}

function NoticeList({ notices }: { notices: Notice[] }) {
  if (!notices.length) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center">
        <Megaphone className="mx-auto size-5 text-muted-foreground" />
        <p className="mt-2 text-sm font-medium">No notices yet</p>
        <p className="text-xs text-muted-foreground">School announcements will appear here.</p>
      </div>
    );
  }
  return (
    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {notices.map((notice) => (
        <article key={notice.id} className="px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 flex-1 font-medium">{notice.title}</p>
            {notice.createdAt ? (
              <time className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatDate(notice.createdAt)}
              </time>
            ) : null}
          </div>
          <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{notice.body}</p>
        </article>
      ))}
    </div>
  );
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="font-heading text-base font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

function usePortalHome() {
  const [data, setData] = useState<PortalHome | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    apiGet<PortalHome>("/portal/home")
      .then((d) => {
        if (!cancelled) setData(d);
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
  return { data, loading };
}

function PortalSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
            <Skeleton className="size-10 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-6 w-20" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    </div>
  );
}

export function ParentPortalPage() {
  const { data, loading } = usePortalHome();
  const children = useMemo(() => data?.children ?? [], [data]);
  const dues = data?.dues ?? [];
  const totals = duesTotals(dues);
  const boardResults = data?.boardResults ?? [];

  // Per child, the same roll-up the results page shows, so the card can lead with a
  // single number instead of a list the parent has to read.
  const childSummaries = useMemo(() => {
    const rows = data?.results ?? [];
    return children.map((child) => {
      const enrollmentIds = child.student.enrollments.map((e) => e.id);
      const mine = rows.filter((r) => {
        const id = r.submission?.studentEnrollmentId;
        return id == null ? false : enrollmentIds.includes(id);
      });
      const terms = groupResultsByTerm(mine);
      return {
        studentId: child.student.id,
        overall: overallFromTerms(terms),
        termCount: terms.length,
      };
    });
  }, [children, data]);

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          icon={PAGE_ICONS.portalParent}
          title="Parent portal"
          description="Your children, fees, results and school notices."
        />
        <PortalSkeleton />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={PAGE_ICONS.portalParent}
        title="Parent portal"
        description="Your children, fees, results and school notices."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <PortalTile icon={GraduationCap} label="Children" value={children.length} tone="primary" />
        <PortalTile
          icon={Wallet}
          label="Outstanding"
          value={`₹${money(totals.outstanding)}`}
          hint={totals.outstanding > 0 ? "Payment pending" : "All clear"}
          tone={totals.outstanding > 0 ? "warning" : "success"}
          to="../my-fees"
        />
        <PortalTile icon={Award} label="Terms published" value={childSummaries.reduce((sum, s) => sum + s.termCount, 0)} to="../my-results" tone="info" />
        <PortalTile icon={Landmark} label="Board results" value={boardResults.length} to="../my-results" tone="primary" />
      </div>

      <section className="space-y-3">
        <SectionTitle>Children</SectionTitle>
        {children.length ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {children.map((child) => {
              const enrollment = child.student.enrollments[0];
              const summary = childSummaries.find((s) => s.studentId === child.student.id);
              return (
                <Link
                  key={child.student.id}
                  to="../my-results"
                  className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/30 hover:bg-muted/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <Avatar>
                    <AvatarFallback>
                      {initials(child.student.firstName, child.student.lastName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {child.student.firstName} {child.student.lastName}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {enrollment?.class?.className ?? "No active class"}
                      {enrollment?.section ? ` · ${enrollment.section.sectionName}` : ""}
                      {enrollment?.rollNumber ? ` · Roll ${enrollment.rollNumber}` : ""}
                    </p>
                  </div>
                  {summary && summary.overall.total > 0 ? (
                    <ScoreRing
                      percentage={summary.overall.percentage}
                      tone={gradeTone(summary.overall.grade)}
                      size="sm"
                      caption={summary.overall.grade}
                    />
                  ) : (
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground"
                      strokeWidth={1.75}
                    />
                  )}
                </Link>
              );
            })}
          </div>
        ) : (
          <PageEmpty
            icon={GraduationCap}
            title="No children linked"
            description="Ask the school office to link your child's record to this login."
          />
        )}
      </section>

      <section className="space-y-3">
        <SectionTitle>Quick actions</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <QuickAction icon={Award} label="Results & marksheets" to="../my-results" />
          <QuickAction icon={IndianRupee} label="Fees & receipts" to="../my-fees" />
          <QuickAction icon={Megaphone} label="School notices" to="../notices" />
          <QuickAction icon={CalendarDays} label="Class timetable" to="../timetable" />
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
      <section className="space-y-3">
        <SectionTitle>
          Fee dues
          {dues.length ? (
            <span className="ml-2 text-xs font-normal text-muted-foreground tabular-nums">
              ₹{money(totals.paid)} paid of ₹{money(totals.due)}
            </span>
          ) : null}
        </SectionTitle>
        {dues.length ? (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {dues.slice(0, 8).map((due, i) => (
              <div
                key={`${due.periodKey}-${i}`}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <Receipt className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                  <span className="text-sm font-medium">{due.periodKey}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm tabular-nums text-muted-foreground">
                    ₹{money(due.amountPaid)} / ₹{money(due.amountDue)}
                  </span>
                  <StatusBadge tone={feeStatusTone(due.status)}>
                    {due.status.replaceAll("_", " ").toLowerCase()}
                  </StatusBadge>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center">
            <Wallet className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">No dues raised</p>
            <p className="text-xs text-muted-foreground">Fee dues appear here once the school raises them.</p>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <SectionTitle>Notices</SectionTitle>
        <NoticeList notices={data?.notices ?? []} />
      </section>
      </div>
    </div>
  );
}

export function StudentPortalPage() {
  const { data, loading } = usePortalHome();
  const { academicYearId } = useOutletContext<SessionCtx>();
  const week = useMyTimetable(academicYearId);
  const periodsToday = week.data?.entries.filter((e) => e.dayOfWeek === todayKey()).length ?? 0;
  const dues = data?.dues ?? [];
  const totals = duesTotals(dues);
  const boardResults = data?.boardResults ?? [];
  const terms = useMemo(() => groupResultsByTerm(data?.results ?? []), [data]);
  const overall = overallFromTerms(terms);
  const latestTerm = terms[terms.length - 1];
  const latestBoard = boardResults[0];

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          icon={PAGE_ICONS.portalStudent}
          title="Student portal"
          description="Your class, fees, results and notices."
        />
        <PortalSkeleton />
      </div>
    );
  }

  const name = data?.student
    ? `${data.student.firstName} ${data.student.lastName}`.trim()
    : "Student";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={PAGE_ICONS.portalStudent}
        title="Student portal"
        description="Your class, fees, results and notices."
      />

      <section className="flex flex-wrap items-center gap-5 rounded-xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-xs">
        <Avatar size="lg">
          <AvatarFallback>
            {initials(data?.student?.firstName, data?.student?.lastName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-lg font-semibold tracking-tight">{name}</p>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            {data?.enrollment?.class?.className ?? "No active class"}
            {data?.enrollment?.section ? ` · ${data.enrollment.section.sectionName}` : ""}
            {data?.enrollment?.rollNumber ? ` · Roll ${data.enrollment.rollNumber}` : ""}
          </p>
          {overall.total > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <GradeBadge grade={overall.grade} />
              <span className="text-sm tabular-nums text-muted-foreground">
                {overall.obtained} / {overall.total} marks this session
              </span>
            </div>
          ) : null}
        </div>
        {overall.total > 0 ? (
          <ScoreRing
            percentage={overall.percentage}
            tone={gradeTone(overall.grade)}
            size="md"
            caption="overall"
          />
        ) : null}
      </section>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <PortalTile
          icon={Award}
          label="Latest term"
          value={latestTerm ? `${Math.round(latestTerm.percentage)}%` : "—"}
          hint={latestTerm?.termName}
          to="../my-results"
          tone="info"
        />
        <PortalTile
          icon={Landmark}
          label="Board result"
          value={
            latestBoard
              ? `${BOARD_LEVEL_SHORT[latestBoard.boardLevel]} · ${Math.round(num(latestBoard.percentage))}%`
              : "—"
          }
          hint={latestBoard ? latestBoard.boardName : "None on record"}
          to="../my-results"
          tone="primary"
        />
        <PortalTile
          icon={Wallet}
          label="Outstanding"
          value={`₹${money(totals.outstanding)}`}
          hint={totals.outstanding > 0 ? "Payment pending" : "All clear"}
          tone={totals.outstanding > 0 ? "warning" : "success"}
          to="../my-fees"
        />
        <PortalTile
          icon={CalendarDays}
          label="Periods today"
          value={periodsToday}
          to="../timetable"
          tone="info"
        />
      </div>

      <section className="space-y-3">
        <SectionTitle>Quick actions</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-3">
          <QuickAction icon={Award} label="My results" to="../my-results" />
          <QuickAction icon={IndianRupee} label="My fees" to="../my-fees" />
          <QuickAction icon={CalendarDays} label="Timetable" to="../timetable" />
        </div>
      </section>

      <TodayCard data={week.data} loading={week.loading} to="../timetable" />

      <div className="grid gap-8 lg:grid-cols-2">
      {terms.length ? (
        <section className="space-y-3">
          <SectionTitle
            action={
              <Link to="../my-results" className="text-xs font-medium text-primary hover:underline">
                View all
              </Link>
            }
          >
            Term results
          </SectionTitle>
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {terms.map((term) => (
              <div key={term.key} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{term.termName}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {term.obtained} / {term.total} · {term.papersCount} papers
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium tabular-nums">
                    {Math.round(term.percentage)}%
                  </span>
                  <GradeBadge grade={term.grade} />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className={cn("space-y-3", !terms.length && "lg:col-span-2")}>
        <SectionTitle>Notices</SectionTitle>
        <NoticeList notices={data?.notices ?? []} />
      </section>
      </div>
    </div>
  );
}
