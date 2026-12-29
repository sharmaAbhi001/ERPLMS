import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CircleCheck,
  GraduationCap,
  IndianRupee,
  Plus,
  School,
  Users,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageHeader, SectionHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatCard } from "@/components/stat-card";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { OrganizationSchoolsSkeleton, OutstandingListSkeleton } from "@/components/ui/org-school-skeleton";
import { formatINR, initials } from "@/lib/format";

type OrgSchool = {
  id: number;
  schoolName: string;
  students: number;
  teachers: number;
  outstanding: number;
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export function OrgDashboardPage() {
  const { user, hasPermission } = useAuth();
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<OrgSchool[]>([]);

  useEffect(() => {
    apiGet<{ schools: OrgSchool[] }>("/dashboard/org")
      .then((d) => setSchools(d?.schools ?? []))
      .catch(() => setSchools([]))
      .finally(() => setLoading(false));
  }, []);

  const totals = useMemo(
    () =>
      schools.reduce(
        (acc, s) => ({
          students: acc.students + s.students,
          teachers: acc.teachers + s.teachers,
          outstanding: acc.outstanding + s.outstanding,
        }),
        { students: 0, teachers: 0, outstanding: 0 },
      ),
    [schools],
  );

  const byOutstanding = useMemo(
    () =>
      [...schools]
        .filter((s) => s.outstanding > 0)
        .sort((a, b) => b.outstanding - a.outstanding)
        .slice(0, 6),
    [schools],
  );
  const schoolsWithDues = schools.filter((s) => s.outstanding > 0).length;
  const fullyCollected = schools.length - schoolsWithDues;
  const ratio = totals.teachers ? Math.round(totals.students / totals.teachers) : null;
  const canAdd = hasPermission("org.schools.create");
  const firstName = user?.profile?.firstName;
  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={PAGE_ICONS.org}
        title={`${greeting()}${firstName ? `, ${firstName}` : ""}`}
        description={`${user?.organization?.name ?? "Organization"} · ${today}`}
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link to="/org/schools" />}>
              <School data-icon="inline-start" />
              All schools
            </Button>
            {canAdd ? (
              <Button nativeButton={false} render={<Link to="/org/schools/new" />}>
                <Plus data-icon="inline-start" />
                Add school
              </Button>
            ) : null}
          </>
        }
      />

      {/* KPI row */}
      <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={School} label="Schools" value={schools.length} hint="Campuses in your organization" loading={loading} />
        <StatCard
          icon={GraduationCap}
          tone="info"
          label="Students"
          value={totals.students.toLocaleString("en-IN")}
          hint="Active enrolments"
          loading={loading}
        />
        <StatCard
          icon={Users}
          tone="success"
          label="Teachers"
          value={totals.teachers.toLocaleString("en-IN")}
          hint={ratio ? `${ratio} students per teacher` : "No teachers yet"}
          loading={loading}
        />
        <StatCard
          icon={IndianRupee}
          tone="warning"
          label="Outstanding fees"
          value={formatINR(totals.outstanding)}
          hint="Pending across all schools"
          loading={loading}
        />
      </section>

      {!loading && schools.length === 0 ? (
        <PageEmpty
          icon={School}
          title="No schools yet"
          description="Add your first campus to start managing academic years, students and fees."
          action={
            canAdd ? (
              <Button nativeButton={false} render={<Link to="/org/schools/new" />}>
                <Plus data-icon="inline-start" />
                Add school
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-8 xl:grid-cols-3">
          {/* Campuses */}
          <section className="xl:col-span-2">
            <SectionHeader
              title="Campuses"
              description="Students, teachers and pending fees for each school."
            />
            {loading ? (
              <OrganizationSchoolsSkeleton />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {schools.map((s) => (
                  <Link key={s.id} to={`/org/schools/${s.id}`} className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <Card className="h-full transition-shadow group-hover:shadow-md group-hover:ring-primary/30">
                      <CardContent className="space-y-4">
                        <div className="flex items-center gap-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary">
                            {initials(s.schoolName)}
                          </span>
                          <p className="min-w-0 flex-1 truncate font-semibold">{s.schoolName}</p>
                          <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                        </div>
                        <dl className="grid grid-cols-3 gap-2">
                          <Metric label="Students" value={s.students.toLocaleString("en-IN")} />
                          <Metric label="Teachers" value={s.teachers.toLocaleString("en-IN")} />
                          <Metric
                            label="Outstanding"
                            value={formatINR(s.outstanding, true)}
                            tone={s.outstanding > 0 ? "warning" : undefined}
                          />
                        </dl>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Outstanding ranking */}
          <section>
            <SectionHeader title="Outstanding fees" description="Where pending fees sit across your schools." />
            <Card className="gap-0 py-0">
              {loading ? (
                <CardContent className="py-5">
                  <OutstandingListSkeleton />
                </CardContent>
              ) : totals.outstanding === 0 ? (
                <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                  <span className="flex size-11 items-center justify-center rounded-full bg-success-soft text-success-foreground">
                    <CircleCheck className="size-5" />
                  </span>
                  <div>
                    <p className="font-medium">All fees collected</p>
                    <p className="text-sm text-muted-foreground">No school has pending dues right now.</p>
                  </div>
                </CardContent>
              ) : (
                <>
                  {/* Total */}
                  <div className="border-b border-border bg-warning-soft px-5 py-4">
                    <p className="text-xs font-medium text-muted-foreground">Total pending</p>
                    <div className="mt-1 flex items-end justify-between gap-3">
                      <p className="text-2xl font-semibold tracking-tight tabular-nums">
                        {formatINR(totals.outstanding)}
                      </p>
                      <p className="pb-1 text-xs text-muted-foreground">
                        {schoolsWithDues} of {schools.length} {schools.length === 1 ? "school" : "schools"} with dues
                      </p>
                    </div>
                  </div>

                  {/* Per school */}
                  <ol className="divide-y divide-border">
                    {byOutstanding.map((s) => {
                      const share = Math.round((s.outstanding / totals.outstanding) * 100);
                      const perStudent = s.students ? s.outstanding / s.students : null;
                      return (
                        <li key={s.id}>
                          <Link
                            to={`/org/schools/${s.id}`}
                            className="group block px-5 py-4 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                          >
                            <div className="flex items-center gap-3">
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-xs font-semibold text-warning-foreground">
                                {initials(s.schoolName)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium group-hover:text-primary">{s.schoolName}</p>
                                <p className="truncate text-xs text-muted-foreground">
                                  {s.students.toLocaleString("en-IN")} students
                                  {perStudent !== null ? ` · ${formatINR(perStudent)} per student` : ""}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="text-sm font-semibold tabular-nums">{formatINR(s.outstanding)}</p>
                                <p className="text-xs text-muted-foreground tabular-nums">{share}% of total</p>
                              </div>
                            </div>
                            <div
                              className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
                              role="img"
                              aria-label={`${s.schoolName}: ${share}% of total pending fees`}
                            >
                              <div
                                className="h-full rounded-full bg-warning transition-[width] duration-500"
                                style={{ width: `${Math.max(share, 2)}%` }}
                              />
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ol>

                  {fullyCollected > 0 ? (
                    <div className="flex items-center gap-2 border-t border-border px-5 py-3 text-xs text-muted-foreground">
                      <CircleCheck className="size-3.5 text-success" />
                      {fullyCollected} {fullyCollected === 1 ? "school has" : "schools have"} no pending fees
                    </div>
                  ) : null}
                </>
              )}
            </Card>
          </section>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2">
      <dt className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">{label}</dt>
      <dd
        className={
          tone === "warning"
            ? "mt-0.5 truncate text-sm font-semibold text-warning-foreground tabular-nums"
            : "mt-0.5 truncate text-sm font-semibold tabular-nums"
        }
      >
        {value}
      </dd>
    </div>
  );
}
