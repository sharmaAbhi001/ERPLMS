import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Award,
  Banknote,
  ClipboardCheck,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Presentation,
  Upload,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { seesSchoolFigures } from "@/lib/access";
import { useAuth } from "@/lib/auth";
import { MyDayPage } from "@/pages/me/MyDayPage";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { PageStack, SectionCard } from "@/components/data-kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "./session-ctx";

type MyClass = { classId: number; className: string; sectionId: number; sectionName: string; isClassTeacher: boolean };

type Dash = {
  /** "assigned" when the API scoped the figures to the caller's own sections (teacher). */
  scope?: "school" | "assigned";
  studentCount: number;
  teacherCount: number | null;
  classCount: number;
  /** null when the caller has no fee permission. */
  fees: { outstanding: number; collected: number; totalDue: number } | null;
  attendancePct: number | null;
  unpublishedResults: number;
  myClasses?: MyClass[];
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** School figures for people who run the school or teach; everyone else gets their own day. */
export function SessionDashboardPage() {
  const { user } = useAuth();
  return seesSchoolFigures(user) ? <SchoolDashboard /> : <MyDayPage />;
}

function SchoolDashboard() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const can = (...codes: string[]) => codes.some((c) => hasPermission(c));
  const [data, setData] = useState<Dash | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setData(null);
    setFailed(false);
    apiGet<Dash>(`/dashboard/school?schoolId=${schoolId}&academicYearId=${academicYearId}`)
      .then(setData)
      .catch(() => setFailed(true));
  }, [schoolId, academicYearId]);

  const loading = data == null && !failed;
  const fees = data?.fees;
  const collectedPct = fees && fees.totalDue > 0 ? Math.round((fees.collected / fees.totalDue) * 100) : null;
  const perTeacher = data && data.teacherCount ? Math.round(data.studentCount / data.teacherCount) : null;
  const firstName = user?.profile?.firstName;
  const mine = data?.scope === "assigned";
  const canAdmit = can("school.students.manage");

  // Only offer what this user can actually do.
  const actions = (
    [
      {
        to: "../attendance",
        icon: ClipboardCheck,
        label: t("dash.takeAttendance"),
        text: mine ? "Mark today's register for your classes" : "Mark today's register",
        show: can("school.attendance.manage", "school.attendance.manage.assigned"),
      },
      {
        to: "../exams",
        icon: Award,
        label: "Enter marks",
        text: "Exams and marks for your classes",
        show: mine && can("school.exams.manage.assigned"),
      },
      {
        to: "../fees/payments",
        icon: Banknote,
        label: t("dash.collectFees"),
        text: "Record a payment, print a receipt",
        show: can("school.fees.manage"),
      },
      { to: "../students/new", icon: UserPlus, label: t("dash.admitStudent"), text: "New admission with parent login", show: canAdmit },
      { to: "../import", icon: Upload, label: t("dash.importRegisters"), text: "Bulk upload from Excel or CSV", show: can("school.import.manage") },
    ] satisfies Array<{ to: string; icon: LucideIcon; label: string; text: string; show: boolean }>
  ).filter((a) => a.show);

  return (
    <PageStack className="gap-8">
      <PageHeader
        icon={LayoutDashboard}
        title={`${greeting()}${firstName ? `, ${firstName}` : ""}`}
        description={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        actions={
          canAdmit ? (
            <Button nativeButton={false} render={<Link to="../students/new" />}>
              <UserPlus data-icon="inline-start" />
              {t("dash.admitStudent")}
            </Button>
          ) : undefined
        }
      />

      <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("dash.students")}
          value={data ? data.studentCount.toLocaleString("en-IN") : "—"}
          hint={mine ? "In your classes" : "Active this year"}
          loading={loading}
        />
        {mine ? (
          <StatCard
            label="My classes"
            value={data?.myClasses?.length ?? 0}
            hint={`${data?.myClasses?.filter((c) => c.isClassTeacher).length ?? 0} as class teacher`}
            loading={loading}
          />
        ) : (
          <StatCard
            label={t("dash.teachers")}
            value={data?.teacherCount != null ? data.teacherCount.toLocaleString("en-IN") : "—"}
            hint={perTeacher ? `${perTeacher} students per teacher` : "No teachers yet"}
            loading={loading}
          />
        )}
        {fees || loading ? (
          <StatCard
            label={mine ? "Outstanding (my class)" : t("dash.outstanding")}
            value={fees ? formatINR(fees.outstanding) : "—"}
            hint={collectedPct != null ? `${collectedPct}% of fees collected` : "No fees due yet"}
            loading={loading}
          />
        ) : !can("school.exams.read", "school.exams.read.assigned") ? (
          <StatCard label="Classes" value={data?.classCount ?? "—"} hint="In this school" loading={loading} />
        ) : (
          <StatCard
            label="Marks to publish"
            value={data?.unpublishedResults ?? 0}
            hint="Graded, not yet published"
            loading={loading}
          />
        )}
        <StatCard
          label={t("dash.attendance")}
          value={data?.attendancePct != null ? `${data.attendancePct}%` : "—"}
          hint={data?.attendancePct != null ? "Average across marked days" : "No attendance marked yet"}
          loading={loading}
        />
      </section>

      {data && data.unpublishedResults > 0 && can("school.exams.read", "school.exams.read.assigned") ? (
        <Link
          to="../results"
          className="group flex items-center gap-4 rounded-xl border border-warning/30 bg-warning-soft px-5 py-4 transition-colors hover:border-warning/60"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-warning-foreground">
            <Award className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {data.unpublishedResults} {data.unpublishedResults === 1 ? "result is" : "results are"} waiting to be published
            </p>
            <p className="text-sm text-muted-foreground">
              {can("school.exams.manage")
                ? "Students and parents can't see marks until you publish them."
                : "Your coordinator publishes them to students and parents."}
            </p>
          </div>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-3">
        {mine && data?.myClasses ? (
          <SectionCard
            className={cn(!fees && "xl:col-span-2")}
            icon={Layers}
            title="My classes"
            description="Sections you teach this year."
            contentClassName="p-2"
          >
            {data.myClasses.length ? (
              <ul>
                {data.myClasses.map((c) => (
                  <li key={c.sectionId}>
                    <Link
                      to={`../students`}
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-muted"
                    >
                      <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                        {c.sectionName}
                      </span>
                      <span className="flex-1 text-sm font-medium">
                        {c.className} · Section {c.sectionName}
                      </span>
                      {c.isClassTeacher ? (
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-foreground">
                          Class teacher
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-6 text-sm text-muted-foreground">
                You haven't been assigned to any class yet. Ask the school admin to assign you under Teachers.
              </p>
            )}
          </SectionCard>
        ) : null}

        {/* Fee collection */}
        {fees || loading ? (
        <SectionCard
          className={cn(!mine && "xl:col-span-2")}
          icon={IndianRupee}
          title="Fee collection"
          description={mine ? "Your class, this academic year." : "This academic year, all classes."}
          actions={
            <Button size="sm" variant="outline" nativeButton={false} render={<Link to="../fees/reports" />}>
              View reports
            </Button>
          }
        >
          {loading ? (
            <div className="space-y-5">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-3 rounded-full" />
              <div className="grid grid-cols-3 gap-4">
                <Skeleton className="h-16 rounded-lg" />
                <Skeleton className="h-16 rounded-lg" />
                <Skeleton className="h-16 rounded-lg" />
              </div>
            </div>
          ) : !fees || fees.totalDue === 0 ? (
            <div className="flex flex-col items-start gap-3 py-2">
              <p className="text-sm text-muted-foreground">
                {can("school.fees.manage")
                  ? "No fees are due yet. Set up a fee plan for each class and dues are created automatically when students are admitted."
                  : "No fees are due yet."}
              </p>
              {can("school.fees.manage") ? (
                <Button size="sm" nativeButton={false} render={<Link to="../fees" />}>
                  Set up fee plans
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-3xl font-semibold tracking-tight tabular-nums">{collectedPct}%</p>
                  <p className="text-sm text-muted-foreground">collected of {formatINR(fees.totalDue)} due</p>
                </div>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${collectedPct}% of fees collected`}>
                <div className="h-full bg-chart-1 transition-[width] duration-500" style={{ width: `${collectedPct}%` }} />
              </div>
              <dl className="grid gap-3 sm:grid-cols-3">
                <FeeFigure label="Total due" value={formatINR(fees.totalDue)} />
                <FeeFigure label="Collected" value={formatINR(fees.collected)} dot="bg-chart-1" />
                <FeeFigure label="Outstanding" value={formatINR(fees.outstanding)} dot="bg-warning" />
              </dl>
            </div>
          )}
        </SectionCard>
        ) : null}

        {/* Quick actions */}
        <SectionCard title="Quick actions" description="Everyday tasks." contentClassName="p-2">
          <ul>
            {actions.map(({ to, icon: Icon, label, text }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="group flex items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-4" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{text}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      {/* School structure */}
      {!mine ? (
        <section className="grid gap-4 sm:grid-cols-3">
          <StructureLink to="../classes" icon={Layers} label="Classes" value={data?.classCount} loading={loading} />
          <StructureLink to="../students" icon={Users} label="Students" value={data?.studentCount} loading={loading} />
          {can("school.teachers.read") ? (
            <StructureLink to="../teachers" icon={Presentation} label="Teachers" value={data?.teacherCount ?? undefined} loading={loading} />
          ) : null}
        </section>
      ) : null}

      {can("school.import.manage") ? <p className="text-sm text-muted-foreground">{t("dash.importHint")}</p> : null}
    </PageStack>
  );
}

function FeeFigure({ label, value, dot }: { label: string; value: string; dot?: string }) {
  return (
    <div className="rounded-lg bg-muted/60 px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {dot ? <span className={cn("size-2 rounded-full", dot)} /> : null}
        {label}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function StructureLink({
  to,
  icon: Icon,
  label,
  value,
  loading,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  value?: number;
  loading: boolean;
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="size-4 text-muted-foreground" strokeWidth={1.75} />
      <span className="flex-1 text-sm font-medium">{label}</span>
      {loading ? (
        <Skeleton className="h-4 w-8" />
      ) : (
        <span className="text-sm font-semibold tabular-nums">{value?.toLocaleString("en-IN") ?? "—"}</span>
      )}
      <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
