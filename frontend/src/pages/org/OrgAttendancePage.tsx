import { NumberCard, NumberCards, PageMessage, SectionCard } from "@/components/portal/portal-kit";
import { BarList, Muted, ReportGate, ReportPage, SchoolReport } from "@/components/portal/report-kit";
import { count, plural, shortDay } from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";

type Row = {
  id: number; name: string; yearId: number | null; inPlan: boolean; day: string | null;
  attended: number; absent: number; onLeave: number; late: number; total: number; pct: number | null; low: boolean;
  sectionsMarked: number; sectionsTotal: number;
};
type Report = {
  day: string | null;
  isToday: boolean;
  schools: Row[];
  totals: { pct: number | null; attended: number; absent: number; onLeave: number; late: number; total: number; sectionsMarked: number; sectionsTotal: number; sectionsNotMarked: number };
  days: Array<{ day: string; pct: number | null; missing: number; total: number; sectionsMarked: number }>;
};

export function OrgAttendancePage() {
  const { apiPath, schoolName } = useOrgScope();
  const report = useApi<Report>(apiPath("/org-reports/attendance"));
  const { data } = report;
  const title = "Attendance";
  if (!data?.schools.length) return <ReportGate title={title} report={report} schools={data?.schools} cards={4} />;

  if (!data.schools.some((s) => s.inPlan)) {
    return <ReportPage title={title}><PageMessage title="Attendance is not in your plan" text="Ask your ERPLMS contact to add the Attendance module to see it here." /></ReportPage>;
  }
  const t = data.totals;
  if (!t.sectionsTotal) {
    return <ReportPage title={title}><PageMessage title="No students yet" text="Attendance starts once a school has students in its sections." /></ReportPage>;
  }

  const day = data.day ? shortDay(data.day) : null;
  const when = data.isToday ? "today" : `on ${day}`;
  const marked = data.day !== null;
  const everyone = `Out of ${plural(t.total, "student")}`;

  return (
    <ReportPage
      title={title}
      summary={
        !marked
          ? "No section has been marked in the last week."
          : data.isToday
            ? `Today in ${schoolName ?? "all schools"}.`
            : `Today is not marked yet. Showing ${day}, the last day that was marked.`
      }
    >
      <NumberCards>
        <NumberCard
          lead
          label={marked && !data.isToday ? `Attendance on ${day}` : "Attendance today"}
          value={t.pct === null ? "Not marked" : `${t.pct}%`}
          note={t.pct === null ? `None of ${plural(t.sectionsTotal, "section")} marked this week` : `${count(t.attended)} of ${plural(t.total, "student")} came`}
        />
        <NumberCard label="Absent" value={marked ? count(t.absent) : "–"} note={marked ? everyone : "Nothing marked yet"} />
        <NumberCard label="On leave" value={marked ? count(t.onLeave) : "–"} note={marked ? "Leave was asked for and noted" : "Nothing marked yet"} />
        <NumberCard label="Sections not marked" value={count(t.sectionsNotMarked)} note={`${count(t.sectionsMarked)} of ${plural(t.sectionsTotal, "section")} marked ${marked ? when : "this week"}`} />
      </NumberCards>
      <SchoolReport
        title={data.isToday ? "Today by school" : "By school"}
        note="Present includes students who came late. Open a school to see its registers."
        rows={data.schools}
        open="attendance"
        openLabel="Open attendance"
        columns={[
          {
            label: "Attendance",
            cell: (r) => {
              if (!r.inPlan) return <Muted>Not in plan</Muted>;
              if (!r.sectionsTotal) return <Muted>No students yet</Muted>;
              if (r.pct === null) return <Muted>Not marked this week</Muted>;
              return (
                <>
                  <span className={r.low ? "font-semibold text-destructive" : "font-semibold"}>{r.pct}%{r.low ? ", low" : ""}</span>
                  {r.day !== data.day ? <p className="mt-0.5 text-xs text-muted-foreground">Last marked {shortDay(r.day!)}</p> : null}
                </>
              );
            },
          },
          { label: "Present", number: true, cell: (r) => (r.day ? count(r.attended) : "–") },
          { label: "Absent", number: true, cell: (r) => (r.day ? count(r.absent) : "–") },
          { label: "On leave", number: true, cell: (r) => (r.day ? count(r.onLeave) : "–") },
          { label: "Came late", number: true, cell: (r) => (r.day ? count(r.late) : "–") },
          { label: "Sections marked", number: true, cell: (r) => (r.inPlan && r.sectionsTotal ? `${count(r.sectionsMarked)} of ${count(r.sectionsTotal)}` : "–") },
        ]}
      />
      <SectionCard title={data.days.length > 1 ? `Last ${data.days.length} school days` : "Last school days"} note="Days when at least one section was marked.">
        {data.days.length ? (
          <BarList
            rows={data.days.map((d) => ({
              key: d.day,
              label: shortDay(d.day),
              note: `${plural(d.missing, "student")} not in school`,
              share: d.pct ?? 0,
              value: `${d.pct ?? 0}%`,
            }))}
          />
        ) : (
          <p className="px-5 pb-8 text-sm text-muted-foreground">No attendance in the last three weeks.</p>
        )}
      </SectionCard>
    </ReportPage>
  );
}
