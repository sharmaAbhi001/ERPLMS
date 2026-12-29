import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarRange,
  GraduationCap,
  MapPin,
  Plus,
  School as SchoolIcon,
  Search,
  UserRound,
  Users,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { OrgSchoolsSkeleton } from "@/components/ui/org-schools-skeleton";
import { initials } from "@/lib/format";

type School = {
  id: number;
  schoolName: string;
  schoolCode: string;
  status: string;
  schoolCity?: string | null;
  principalName?: string | null;
  _count: { academicYears: number; students: number; teachers: number };
};

function schoolTone(status: string): StatusTone {
  if (status === "ACTIVE") return "success";
  if (status === "INACTIVE" || status === "SUSPENDED") return "warning";
  return "muted";
}

function titleCase(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

export function OrgSchoolsPage() {
  const { hasPermission, user } = useAuth();
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const schoolScoped = user?.accessLevel === "SCHOOL" || Boolean(user?.schoolId);
  const canAdd = !schoolScoped && hasPermission("org.schools.create");

  useEffect(() => {
    apiGet<School[]>("/schools")
      .then(setSchools)
      .catch(() => setSchools([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter((s) =>
      [s.schoolName, s.schoolCode, s.schoolCity, s.principalName]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q)),
    );
  }, [schools, query]);

  return (
    <div>
      <PageHeader
        icon={SchoolIcon}
        title="Schools"
        description={
          loading
            ? "Manage campuses under your organization."
            : `${schools.length} ${schools.length === 1 ? "campus" : "campuses"} in your organization.`
        }
        actions={
          canAdd ? (
            <Button nativeButton={false} render={<Link to="/org/schools/new" />}>
              <Plus data-icon="inline-start" />
              Add school
            </Button>
          ) : null
        }
      />

      {!loading && schools.length > 0 ? (
        <div className="mb-6 max-w-sm">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, code, city or principal"
              aria-label="Search schools"
              className="h-9 pl-9"
            />
          </div>
        </div>
      ) : null}

      {loading ? (
        <OrgSchoolsSkeleton />
      ) : schools.length === 0 ? (
        <PageEmpty
          icon={SchoolIcon}
          title="No schools yet"
          description="Add your first campus to open academic years and start admissions."
          action={
            canAdd ? (
              <Button nativeButton={false} render={<Link to="/org/schools/new" />}>
                <Plus data-icon="inline-start" />
                Add school
              </Button>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <PageEmpty
          icon={Search}
          title="No matching schools"
          description={`Nothing matches “${query}”. Try a different name or code.`}
          action={
            <Button variant="outline" onClick={() => setQuery("")}>
              Clear search
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((s) => (
            <Link
              key={s.id}
              to={`/org/schools/${s.id}`}
              className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card className="h-full transition-shadow group-hover:shadow-md group-hover:ring-primary/30">
                <CardContent className="flex-1 space-y-5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-sm font-semibold text-primary">
                      {initials(s.schoolName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-semibold leading-tight">{s.schoolName}</p>
                      <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        <span className="font-mono">{s.schoolCode}</span>
                        {s.schoolCity ? (
                          <>
                            <span aria-hidden>·</span>
                            <MapPin className="size-3 shrink-0" />
                            <span className="truncate">{s.schoolCity}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <StatusBadge tone={schoolTone(s.status)} icon={false}>
                      {titleCase(s.status)}
                    </StatusBadge>
                  </div>

                  <dl className="grid grid-cols-3 gap-2">
                    <Metric icon={GraduationCap} label="Students" value={s._count.students} />
                    <Metric icon={Users} label="Teachers" value={s._count.teachers} />
                    <Metric icon={CalendarRange} label="Years" value={s._count.academicYears} />
                  </dl>
                </CardContent>
                <CardFooter className="justify-between gap-3 text-xs text-muted-foreground">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <UserRound className="size-3.5 shrink-0" />
                    <span className="truncate">{s.principalName || "No principal set"}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 font-medium text-primary">
                    Manage
                    <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </CardFooter>
              </Card>
            </Link>
          ))}

          {canAdd && !query ? (
            <Link
              to="/org/schools/new"
              className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border text-muted-foreground transition-colors group-hover:border-primary/50 group-hover:bg-primary/5 group-hover:text-primary">
                <span className="flex size-11 items-center justify-center rounded-xl bg-muted group-hover:bg-primary/10">
                  <Plus className="size-5" />
                </span>
                <span className="text-sm font-medium">Add new school</span>
              </div>
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Users;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2.5">
      <dt className="flex items-center gap-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        <Icon className="size-3" />
        {label}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value.toLocaleString("en-IN")}</dd>
    </div>
  );
}
