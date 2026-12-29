import { useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  LoadError,
  LoadingBlock,
  NumberCard,
  NumberCards,
  PageMessage,
  PageTitle,
  PortalButton,
  SectionCard,
  ShareBar,
  StatusPill,
} from "@/components/portal/portal-kit";
import { useAuth } from "@/lib/auth";
import { formatINR } from "@/lib/format";
import {
  attendanceCard,
  count,
  feeCards,
  overviewSummary,
  plural,
  shortDay,
  STATUS_TONE,
  topicPath,
  type AttentionItem,
  type Overview,
  type SchoolRow,
  studentsNote,
} from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

export function OrgOverviewPage() {
  const { hasPermission } = useAuth();
  const { apiPath, schoolId, schoolName } = useOrgScope();
  const { data, error, loading, retry } = useApi<Overview>(apiPath("/org-reports/overview"));
  const title = schoolName ?? "Overview";

  if (error) return <Page title={title}><LoadError what="your schools" onRetry={retry} /></Page>;
  if (loading || !data) return <Page title={title} summary="Loading the latest figures…"><Loading /></Page>;
  if (!data.schools.length) {
    return (
      <Page title={title}>
        <PageMessage
          title="No schools yet"
          text="Add your first school to see its students, attendance and fees here."
          action={hasPermission("org.schools.create") ? <PortalButton main nativeButton={false} render={<Link to="/org/schools/new" />}>Add school</PortalButton> : undefined}
        />
      </Page>
    );
  }

  const shown = schoolId ? data.schools.filter((s) => s.id === schoolId) : data.schools;
  const [collected, outstanding] = feeCards(data);
  const students = {
    label: "Students",
    value: count(data.totals.students),
    note: studentsNote(shown.length, data.totals.teachers),
  };

  return (
    <Page title={title} summary={overviewSummary(shown)}>
      <NumberCards>
        <NumberCard lead {...students} />
        <NumberCard {...attendanceCard(data)} />
        <NumberCard {...collected} />
        <NumberCard {...outstanding} />
      </NumberCards>
      <CompareSchools rows={data.schools} month={data.month.name} selected={schoolId} latestDay={data.totals.attendance?.day ?? null} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <FeeChart months={data.feeMonths} inPlan={data.totals.fees !== null} />
        <Attention items={data.attention} />
      </div>
    </Page>
  );
}

function Page({ title, summary, children }: { title: string; summary?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-5">
      <PageTitle title={title} summary={summary} />
      {children}
    </div>
  );
}

function Loading() {
  return (
    <div className="grid gap-5" aria-hidden>
      <NumberCards>
        {[1, 2, 3, 4].map((i) => <LoadingBlock key={i} className="h-[138px]" />)}
      </NumberCards>
      <LoadingBlock className="h-80" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <LoadingBlock className="h-80" />
        <LoadingBlock className="h-80" />
      </div>
    </div>
  );
}

const head = "h-10 bg-transparent px-3 text-[13px] font-medium tracking-normal normal-case first:pl-5 last:pr-5";
const cell = "px-3 py-3 align-top first:pl-5 last:pr-5";
const cellLink = "rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
/** On small screens the school name stays in view while the other columns scroll. */
const pinned = "sticky left-0 z-10 min-w-48 bg-card lg:static";
const small = "mt-0.5 text-xs text-muted-foreground";

function CompareSchools({ rows, month, selected, latestDay }: { rows: SchoolRow[]; month: string; selected: number | null; latestDay: string | null }) {
  const { link } = useOrgScope();
  return (
    <SectionCard title={rows.length === 1 ? "Your school" : "Compare schools"} note={`Fees collected is the share of ${month} fees already due that has been paid.`}>
      <Table className="min-w-[760px] lg:min-w-[860px]">
        <TableHeader>
          <TableRow className="border-t hover:bg-transparent">
            <TableHead className={cn(head, pinned)}>School</TableHead>
            <TableHead className={cn(head, "text-right")}>Students</TableHead>
            <TableHead className={cn(head, "pl-8")}>Attendance</TableHead>
            <TableHead className={head}>Fees collected</TableHead>
            <TableHead className={cn(head, "text-right")}>Outstanding</TableHead>
            <TableHead className={cn(head, "hidden pl-8 lg:table-cell")}>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((s) => (
            <TableRow key={s.id} aria-current={s.id === selected || undefined} className={s.id === selected ? "bg-muted" : undefined}>
              <TableCell className={cn(cell, pinned, "max-w-72 whitespace-normal", s.id === selected && "bg-muted")}>
                <Link to={link(`/org/schools/${s.id}`, s.id)} className={cellLink}>{s.name}</Link>
                <p className={small}>{s.city ?? "City not added"}</p>
                <div className="mt-2 lg:hidden"><StatusPill tone={STATUS_TONE[s.status.key]}>{s.status.label}</StatusPill></div>
              </TableCell>
              <TableCell className={cn(cell, "text-right tabular-nums")}>{count(s.students)}</TableCell>
              <TableCell className={cn(cell, "pl-8")}><AttendanceCell school={s} latestDay={latestDay} /></TableCell>
              <TableCell className={cn(cell, "w-52")}><FeesCell school={s} /></TableCell>
              <TableCell className={cn(cell, "text-right tabular-nums")}>
                {s.fees ? formatINR(s.fees.outstanding) : <span className="text-muted-foreground">Not in plan</span>}
              </TableCell>
              <TableCell className={cn(cell, "hidden pl-8 lg:table-cell")}><StatusPill tone={STATUS_TONE[s.status.key]}>{s.status.label}</StatusPill></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SectionCard>
  );
}

function AttendanceCell({ school: s, latestDay }: { school: SchoolRow; latestDay: string | null }) {
  const { link } = useOrgScope();
  const a = s.attendance;
  if (!a) return <span className="text-muted-foreground">Not in plan</span>;
  if (!s.students) return <span className="text-muted-foreground">No students yet</span>;
  if (a.pct === null || !a.day) return <span className="text-muted-foreground">Not marked this week</span>;
  return (
    <>
      <Link to={link("/org/attendance", s.id)} className={cn(cellLink, "tabular-nums")}>{a.pct}%</Link>
      <p className={small}>
        {a.day === latestDay ? `${a.sectionsMarked} of ${plural(a.sectionsTotal, "section")} marked` : `Last marked ${shortDay(a.day)}`}
      </p>
    </>
  );
}

function FeesCell({ school: s }: { school: SchoolRow }) {
  const { link } = useOrgScope();
  if (!s.fees) return <span className="text-muted-foreground">Not in plan</span>;
  if (s.fees.pct === null) return <span className="text-muted-foreground">{s.fees.hasFees ? "Nothing due yet" : "No fees set up"}</span>;
  return (
    <div className="flex items-center gap-3 pt-px">
      <Link to={link("/org/fees", s.id)} className={cn(cellLink, "w-10 shrink-0 tabular-nums")}>{s.fees.pct}%</Link>
      <ShareBar value={s.fees.pct} />
    </div>
  );
}

function FeeChart({ months, inPlan }: { months: Overview["feeMonths"]; inPlan: boolean }) {
  const due = months.reduce((t, m) => t + m.due, 0);
  const collected = months.reduce((t, m) => t + m.collected, 0);
  if (!inPlan || !due) {
    return (
      <SectionCard title="Fee collection by month">
        <p className="px-5 pb-8 text-sm text-muted-foreground">
          {inPlan ? "No fees are due yet. The chart starts once a school assigns fees to its students." : "Fees are not in the plan."}
        </p>
      </SectionCard>
    );
  }
  const first = months[0]!;
  const rows = months.map((m) => ({ ...m, unpaid: Math.max(0, m.due - m.collected), short: m.name.slice(0, 3) }));
  return (
    <SectionCard
      title="Fee collection by month"
      note={`${Math.round((collected / due) * 100)}% of fees due since ${first.name} collected: ${formatINR(collected)} of ${formatINR(due)}`}
    >
      <div className="mt-auto px-3 pb-4 sm:px-5">
        <ChartContainer
          config={{ collected: { label: "Collected", color: "var(--chart-1)" }, unpaid: { label: "Not collected", color: "var(--chart-2)" } }}
          className="aspect-auto h-64 w-full"
          role="img"
          aria-label={rows.map((m) => `${m.name}: ${formatINR(m.collected)} of ${formatINR(m.due)} collected`).join(". ")}
        >
          <BarChart data={rows} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barCategoryGap="28%" maxBarSize={48}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="short" tickLine={false} axisLine={false} tickMargin={8} interval={0} tick={{ fill: "var(--muted-foreground)" }} />
            <YAxis tickLine={false} axisLine={false} width={52} tick={{ fill: "var(--muted-foreground)" }} tickFormatter={(v: number) => formatINR(v, true)} />
            <ChartTooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const m = payload?.[0]?.payload as (typeof rows)[number] | undefined;
                if (!active || !m) return null;
                return (
                  <div className="rounded-[8px] border bg-popover px-3 py-2 text-xs text-popover-foreground">
                    <p className="font-semibold">{m.name}: {Math.round((m.collected / m.due) * 100)}% collected</p>
                    <p className="mt-1 text-muted-foreground tabular-nums">{formatINR(m.collected)} collected</p>
                    <p className="text-muted-foreground tabular-nums">{formatINR(m.unpaid)} not collected</p>
                  </div>
                );
              }}
            />
            <Bar dataKey="collected" stackId="fees" fill="var(--color-collected)" isAnimationActive={false} />
            <Bar dataKey="unpaid" stackId="fees" fill="var(--color-unpaid)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
        <div aria-hidden className="mt-3 flex gap-5 px-2 text-[13px] sm:px-0 text-muted-foreground">
          <span className="flex items-center gap-2"><i className="size-2.5 rounded-[3px] bg-chart-1" />Collected</span>
          <span className="flex items-center gap-2"><i className="size-2.5 rounded-[3px] bg-chart-2" />Not collected</span>
        </div>
      </div>
    </SectionCard>
  );
}

const FIRST_SHOWN = 5;

function Attention({ items }: { items: AttentionItem[] }) {
  const { link } = useOrgScope();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST_SHOWN);
  return (
    <SectionCard title="Needs your attention" note={items.length ? `${plural(items.length, "thing")} to look at${items.length > 1 ? ", most urgent first" : ""}` : undefined}>
      {items.length === 0 ? (
        <p className="px-5 pb-8 text-sm text-muted-foreground">Nothing needs you right now. Fees, attendance and marks are all on track.</p>
      ) : (
        <ul className="divide-y border-t">
          {shown.map((item) => (
            <li key={`${item.schoolId}-${item.topic}`} className="flex items-center gap-4 px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{item.title}</p>
                <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{item.schoolName}. {item.detail}.</p>
                <div className="mt-2"><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></div>
              </div>
              <PortalButton
                nativeButton={false}
                render={<Link to={link(topicPath(item), item.schoolId)} aria-label={`Open: ${item.title}, ${item.schoolName}`} />}
              >
                Open
              </PortalButton>
            </li>
          ))}
        </ul>
      )}
      {items.length > FIRST_SHOWN ? (
        <div className="border-t px-5 py-3">
          <button type="button" className={cn(cellLink, "text-sm")} aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show ${items.length - FIRST_SHOWN} more`}
          </button>
        </div>
      ) : null}
    </SectionCard>
  );
}
