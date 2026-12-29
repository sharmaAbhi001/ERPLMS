import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { LoadError, LoadingBlock, NumberCards, PageMessage, PageTitle, PortalButton, SectionCard, ShareBar } from "@/components/portal/portal-kit";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/lib/auth";
import { useOrgScope } from "@/lib/org-scope";
import { cn } from "@/lib/utils";

/** The parts every owner report shares: page frame, waiting and empty states, school table. */

type Loadable = { data?: unknown; error?: string; retry: () => void };

export function ReportPage({ title, summary, action, children }: { title: string; summary?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-5">
      <PageTitle title={title} summary={summary} action={action} />
      {children}
    </div>
  );
}

/** What to show instead of the report: an error, a loading outline or "no schools yet". */
export function ReportGate({ title, report, schools, cards }: { title: string; report: Loadable; schools?: unknown[]; cards: number }) {
  const { hasPermission } = useAuth();
  if (report.error) return <ReportPage title={title}><LoadError what={title.toLowerCase()} onRetry={report.retry} /></ReportPage>;
  if (!schools) {
    return (
      <ReportPage title={title} summary="Loading the latest figures…">
        <div className="grid gap-5" aria-hidden>
          <NumberCards>{Array.from({ length: cards }, (_, i) => <LoadingBlock key={i} className="h-[138px]" />)}</NumberCards>
          <LoadingBlock className="h-80" />
        </div>
      </ReportPage>
    );
  }
  return (
    <ReportPage title={title}>
      <PageMessage
        title="No schools yet"
        text={`Add your first school to see its ${title.toLowerCase()} here.`}
        action={hasPermission("org.schools.create") ? <PortalButton main nativeButton={false} render={<Link to="/org/schools/new" />}>Add school</PortalButton> : undefined}
      />
    </ReportPage>
  );
}

export type Column<T> = {
  label: string;
  /** Numbers line up on the right. */
  number?: boolean;
  className?: string;
  cell: (row: T) => ReactNode;
  /** Shown in the row that adds everything up. */
  total?: ReactNode;
};
type SchoolLine = { id: number; name: string; yearId: number | null; inPlan?: boolean };

const edge = "px-3 first:pl-5 last:pr-5";
const pinned = "sticky left-0 z-10 min-w-44 bg-card lg:static";

/** One line for each school, ending in a button that opens the right page inside that school. */
export function SchoolReport<T extends SchoolLine>({
  title, note, rows, columns, open, openLabel, totals = false, minWidth = "min-w-[800px]",
}: {
  title: string;
  note?: ReactNode;
  rows: T[];
  columns: Column<T>[];
  /** Page inside the school, such as "fees/reports". */
  open: string;
  openLabel: string;
  totals?: boolean;
  minWidth?: string;
}) {
  const { link } = useOrgScope();
  const showTotals = totals && rows.length > 1;
  const align = (c: Column<T>) => cn(edge, c.number && "text-right tabular-nums", c.className);
  return (
    <SectionCard title={title} note={note}>
      <Table className={minWidth}>
        <TableHeader>
          <TableRow className="border-t hover:bg-transparent">
            <TableHead className={cn(edge, pinned, "h-10 text-[13px] font-medium tracking-normal normal-case")}>School</TableHead>
            {columns.map((c) => (
              <TableHead key={c.label} className={cn(align(c), "h-10 bg-transparent text-[13px] font-medium tracking-normal normal-case")}>{c.label}</TableHead>
            ))}
            <TableHead className={cn(edge, "h-10 bg-transparent")}><span className="sr-only">Open</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className={cn(edge, pinned, "max-w-64 py-3 whitespace-normal")}>
                <Link to={link(`/org/schools/${row.id}`, row.id)} className="rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                  {row.name}
                </Link>
              </TableCell>
              {columns.map((c) => <TableCell key={c.label} className={cn(align(c), "py-3")}>{c.cell(row)}</TableCell>)}
              <TableCell className={cn(edge, "w-px py-3 text-right")}>
                {row.inPlan === false ? null : row.yearId ? (
                  <PortalButton nativeButton={false} render={<Link to={`/s/${row.id}/a/${row.yearId}/${open}`} aria-label={`${openLabel} of ${row.name}`} />}>
                    Open
                  </PortalButton>
                ) : (
                  <PortalButton nativeButton={false} render={<Link to={link(`/org/schools/${row.id}`, row.id)} aria-label={`Set up ${row.name}`} />}>
                    Set up
                  </PortalButton>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        {showTotals ? (
          <TableFooter className="bg-transparent">
            <TableRow className="hover:bg-transparent">
              <TableCell className={cn(edge, pinned, "py-4 font-semibold")}>All schools</TableCell>
              {columns.map((c) => <TableCell key={c.label} className={cn(align(c), "py-4 font-semibold")}>{c.total}</TableCell>)}
              <TableCell />
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </SectionCard>
  );
}

/** A percentage with its bar, or the reason there is none. */
export function Share({ value, none }: { value: number | null; none: string }) {
  if (value === null) return <Muted>{none}</Muted>;
  return (
    <span className="flex w-40 items-center gap-3">
      <span className="w-10 shrink-0 tabular-nums">{value}%</span>
      <ShareBar value={value} />
    </span>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

/** Name, bar and figure on one line, for short lists such as days or subjects. */
export function BarList({ rows, valueWidth = "w-12" }: { rows: Array<{ key: string; label: string; share: number; value: string; note?: string }>; valueWidth?: string }) {
  return (
    <ul className="divide-y border-t">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="text-sm font-medium">{r.label}</p>
            {r.note ? <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{r.note}</p> : null}
          </div>
          <span className="order-last col-span-2 sm:order-none sm:col-span-1"><ShareBar value={r.share} /></span>
          <span className={cn("shrink-0 text-right text-sm font-semibold tabular-nums", valueWidth)}>{r.value}</span>
        </li>
      ))}
    </ul>
  );
}
