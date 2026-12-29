import { useState } from "react";
import { Link } from "react-router-dom";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, StatusPill } from "@/components/portal/portal-kit";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/lib/auth";
import { count, plural, STATUS_TONE, type Overview, type SchoolRow } from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";

/** Beyond this many schools a table is quicker to scan than cards. */
const MOST_CARDS = 10;

export function OrgSchoolListPage() {
  const { hasPermission } = useAuth();
  const { apiPath, schoolId, schoolName, setSchool } = useOrgScope();
  const { data, error, retry } = useApi<Overview>(apiPath("/org-reports/overview"));
  const [query, setQuery] = useState("");
  const canAdd = hasPermission("org.schools.create");
  const add = canAdd ? <PortalButton main nativeButton={false} render={<Link to="/org/schools/new" />}>Add school</PortalButton> : undefined;

  if (error) return <Frame><LoadError what="your schools" onRetry={retry} /></Frame>;
  if (!data) {
    return (
      <Frame summary="Loading your schools…">
        <div aria-hidden className="grid gap-4 lg:grid-cols-2">{[1, 2, 3, 4].map((i) => <LoadingBlock key={i} className="h-72" />)}</div>
      </Frame>
    );
  }
  if (!data.schools.length) {
    return <Frame><PageMessage title="No schools yet" text="Add your first school, then admit its students." action={add} /></Frame>;
  }

  const inScope = schoolId ? data.schools.filter((s) => s.id === schoolId) : data.schools;
  const q = query.trim().toLowerCase();
  const found = inScope.filter((s) => `${s.name} ${s.city ?? ""}`.toLowerCase().includes(q));

  return (
    <Frame
      action={add}
      summary={
        schoolId ? (
          <>
            Showing {schoolName} only.{" "}
            <button type="button" onClick={() => setSchool(null)} className="font-medium text-foreground underline underline-offset-4">
              Show all {data.schools.length}
            </button>
          </>
        ) : (
          `${plural(data.schools.length, "school")} with ${plural(data.totals.students, "student")}`
        )
      }
    >
      {inScope.length > 1 ? (
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by school name or city"
          aria-label="Search schools by name or city"
          className="h-11 max-w-md rounded-[8px] bg-control"
        />
      ) : null}
      {!found.length ? (
        <PageMessage
          title="No school matches"
          text={`No school name or city contains "${query.trim()}".`}
          action={<PortalButton onClick={() => setQuery("")}>Clear search</PortalButton>}
        />
      ) : inScope.length > MOST_CARDS ? (
        <SchoolTable rows={found} />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">{found.map((s) => <SchoolCard key={s.id} school={s} />)}</ul>
      )}
    </Frame>
  );
}

function Frame({ summary, action, children }: { summary?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-5">
      <PageTitle title="Schools" summary={summary} action={action} />
      {children}
    </div>
  );
}

const place = (s: SchoolRow) => [s.city ?? "City not added", s.board ?? "Board not added"].join(", ");
const attendance = (s: SchoolRow) => {
  if (!s.attendance) return "Not in plan";
  if (!s.students) return "No students yet";
  return s.attendance.pct === null ? "Not marked" : `${s.attendance.pct}%`;
};
const fees = (s: SchoolRow) => {
  if (!s.fees) return "Not in plan";
  return s.fees.pct === null ? "None due yet" : `${s.fees.pct}%`;
};

function SchoolCard({ school: s }: { school: SchoolRow }) {
  const { link } = useOrgScope();
  const facts = [
    ["Students", count(s.students)],
    ["Teachers", count(s.teachers)],
    [s.attendance?.isToday === false && s.attendance.pct !== null ? "Last attendance" : "Attendance today", attendance(s)],
    ["Fees collected", fees(s)],
  ];
  return (
    <li className="flex flex-col rounded-[12px] border bg-card p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base leading-6 font-semibold">{s.name}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{place(s)}</p>
        </div>
        <StatusPill tone={STATUS_TONE[s.status.key]}>{s.status.label}</StatusPill>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs leading-4 text-muted-foreground">{label}</dt>
            <dd className={/\d/.test(value!) ? "mt-1 text-lg leading-6 font-semibold tabular-nums" : "mt-1 text-sm leading-6 font-medium"}>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-[13px] text-muted-foreground">{s.principal ? `Principal: ${s.principal}` : "Principal not added"}</p>
        <PortalButton nativeButton={false} render={<Link to={link(`/org/schools/${s.id}`, s.id)} aria-label={`View details of ${s.name}`} />}>
          View details
        </PortalButton>
      </div>
    </li>
  );
}

function SchoolTable({ rows }: { rows: SchoolRow[] }) {
  const { link } = useOrgScope();
  return (
    <div className="overflow-hidden rounded-[12px] border bg-card">
      <Table className="min-w-[860px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {["School", "Students", "Teachers", "Attendance", "Fees collected", "Principal", "Status"].map((h) => (
              <TableHead key={h} className="h-10 bg-transparent px-3 text-[13px] font-medium tracking-normal normal-case first:pl-5 last:pr-5">{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="[&_td]:px-3 [&_td]:py-3 [&_td]:align-top [&_td:first-child]:pl-5 [&_td:last-child]:pr-5">
          {rows.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="whitespace-normal">
                <Link to={link(`/org/schools/${s.id}`, s.id)} className="font-medium underline-offset-4 hover:underline">{s.name}</Link>
                <p className="mt-0.5 text-xs text-muted-foreground">{place(s)}</p>
              </TableCell>
              <TableCell className="tabular-nums">{count(s.students)}</TableCell>
              <TableCell className="tabular-nums">{count(s.teachers)}</TableCell>
              <TableCell>{attendance(s)}</TableCell>
              <TableCell>{fees(s)}</TableCell>
              <TableCell>{s.principal ?? "Not added"}</TableCell>
              <TableCell><StatusPill tone={STATUS_TONE[s.status.key]}>{s.status.label}</StatusPill></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
