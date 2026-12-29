import { useEffect, useState, type ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { ChevronRight, LayoutDashboard } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatINR } from "@/lib/format";
import { monthLabel, type Payslip } from "@/lib/payslip";
import { PageHeader } from "@/components/page-header";
import { PageStack, SectionCard } from "@/components/data-kit";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Loan } from "@/pages/me/SelfServicePages";
import type { SessionCtx } from "@/pages/session/session-ctx";

type Leave = { id: number; startDate: string; endDate: string; status: string };
type Notice = { id: number; title: string; publishedAt: string | null };
type LibrarySummary = { overdue: number; activeLoans: number; available: number };

/** What came back for one card: still loading, the data, not in the plan, or failed. */
type Loaded<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "locked" } | { state: "failed" };

function useLoaded<T>(path: string | null, attempt: number): Loaded<T> {
  const [result, setResult] = useState<Loaded<T>>({ state: "loading" });
  useEffect(() => {
    if (!path) return;
    let stale = false;
    setResult({ state: "loading" });
    apiGet<T>(path)
      .then((data) => !stale && setResult({ state: "ready", data }))
      .catch((e: Error) => !stale && setResult({ state: e instanceof ApiError && e.status === 403 ? "locked" : "failed" }));
    return () => {
      stale = true;
    };
  }, [path, attempt]);
  return result;
}

function Figure<T>({ label, from, show }: { label: string; from: Loaded<T>; show: (data: T) => { value: string | number; hint: string } }) {
  if (from.state === "ready") return <StatCard label={label} {...show(from.data)} />;
  if (from.state === "loading") return <StatCard label={label} value="" hint="" loading />;
  return <StatCard label={label} value="—" hint={from.state === "locked" ? "Not in your school's plan" : "Could not load this"} />;
}

function Row({ to, title, text }: { to: string; title: string; text: string }) {
  return (
    <li>
      <Link
        to={to}
        className="flex min-h-14 items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="block text-[13px] text-muted-foreground">{text}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
      </Link>
    </li>
  );
}

/**
 * Home for people who don't look after classes or school figures: office staff,
 * librarians and HR. Their work first, then their own leave, pay and books.
 */
export function MyDayPage() {
  const { schoolId, academicYearId, portal } = useOutletContext<SessionCtx>();
  const { hasPermission } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const runsLibrary = hasPermission("school.library.manage");
  const runsHr = hasPermission("school.hr.manage");

  const leave = useLoaded<Leave[]>("/me/leave", attempt);
  const payslips = useLoaded<Payslip[]>("/me/payslips", attempt);
  const books = useLoaded<{ loans: Loan[] }>("/me/library", attempt);
  const notices = useLoaded<Notice[]>(`/me/notices?schoolId=${schoolId}&academicYearId=${academicYearId}`, attempt);
  const library = useLoaded<LibrarySummary>(runsLibrary ? `/ops/library/summary?schoolId=${schoolId}` : null, attempt);
  const requests = useLoaded<Leave[]>(runsHr ? `/ops/hr/leave?schoolId=${schoolId}` : null, attempt);

  // The same pages have different addresses in the staff portal and the workspace.
  const at = portal
    ? { leave: "../leave", payslips: "../payslips", books: "../library", library: "../library-desk", hr: "../ops/hr" }
    : { leave: "../me/leave", payslips: "../me/payslips", books: "../me/books", library: "../ops/library", hr: "../ops/hr" };
  const me = useLoaded<{ displayName: string | null }>(portal ? null : `/me/context?schoolId=${schoolId}`, attempt);
  const fullName = portal?.displayName ?? (me.state === "ready" ? me.data.displayName : null);
  const name = fullName?.split(" ")[0];
  const failed = [leave, payslips, books, notices, ...(runsLibrary ? [library] : []), ...(runsHr ? [requests] : [])].some((r) => r.state === "failed");

  let work: ReactNode = null;
  if (runsLibrary) {
    work = (
      <Figure
        label="Books overdue"
        from={library}
        show={(d) => ({ value: d.overdue, hint: `${d.activeLoans} on loan, ${d.available} on the shelf` })}
      />
    );
  } else if (runsHr) {
    work = (
      <Figure
        label="Leave to approve"
        from={requests}
        show={(d) => {
          const waiting = d.filter((l) => l.status === "PENDING").length;
          return { value: waiting, hint: waiting ? "Staff are waiting for an answer" : "Nobody is waiting" };
        }}
      />
    );
  }

  return (
    <PageStack>
      <PageHeader
        icon={LayoutDashboard}
        title={name ? `Hello, ${name}` : "Hello"}
        description={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        actions={
          runsLibrary ? (
            <Button nativeButton={false} render={<Link to={at.library} />}>Open library desk</Button>
          ) : runsHr ? (
            <Button nativeButton={false} render={<Link to={at.hr} />}>Open HR</Button>
          ) : (
            <Button nativeButton={false} render={<Link to={at.leave} />}>Apply for leave</Button>
          )
        }
      />

      {failed ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border bg-card px-5 py-4 text-sm">
          Some of your information did not load. Check your connection and try again.
          <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
        </div>
      ) : null}

      <section aria-label="Your figures" className={work ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" : "grid gap-4 sm:grid-cols-3"}>
        {work}
        <Figure
          label="My leave requests"
          from={leave}
          show={(d) => {
            const waiting = d.filter((l) => l.status === "PENDING").length;
            return { value: waiting, hint: waiting ? "Waiting for approval" : "None waiting for approval" };
          }}
        />
        <Figure
          label="My last salary"
          from={payslips}
          show={(d) => ({ value: d[0] ? formatINR(d[0].net) : "—", hint: d[0]?.run ? `For ${monthLabel(d[0].run.periodKey)}` : "No payslip yet" })}
        />
        <Figure
          label="Books I have"
          from={books}
          show={(d) => {
            const mine = d.loans.filter((l) => !l.returnedAt);
            const late = mine.filter((l) => l.overdue).length;
            return { value: mine.length, hint: late ? `${late} overdue, please return` : mine.length ? "All on time" : "No books borrowed" };
          }}
        />
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <SectionCard title="Latest notices" contentClassName="p-2">
          {notices.state === "loading" ? (
            <div className="space-y-3 p-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : notices.state === "ready" && notices.data.length ? (
            <ul>
              {notices.data.slice(0, 5).map((n) => (
                <Row key={n.id} to="../notices" title={n.title} text={n.publishedAt ? formatDate(n.publishedAt) : ""} />
              ))}
            </ul>
          ) : (
            <p className="px-3 py-6 text-sm text-muted-foreground">
              {notices.state === "locked"
                ? "Notices are not in your school's plan."
                : notices.state === "failed"
                  ? "Notices could not be loaded."
                  : "No notices yet. New ones from the school office appear here."}
            </p>
          )}
        </SectionCard>
        <SectionCard title="Your pages" contentClassName="p-2">
          <ul>
            <Row to={at.leave} title="My leave" text="Apply for leave and see if it was approved" />
            <Row to={at.payslips} title="My payslips" text="See and print your salary slips" />
            <Row to={at.books} title="My books" text="Books you borrowed and when to return them" />
          </ul>
        </SectionCard>
      </div>
    </PageStack>
  );
}
