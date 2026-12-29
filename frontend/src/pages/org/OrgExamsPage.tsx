import { NumberCard, NumberCards, PageMessage, SectionCard, StatusPill, type PillTone } from "@/components/portal/portal-kit";
import { BarList, Muted, ReportGate, ReportPage, SchoolReport } from "@/components/portal/report-kit";
import { count, plural } from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";

type Marks = { expected: number; entered: number; published: number; average: number | null; passedPct: number | null };
type ResultKey = "NONE" | "PENDING" | "READY" | "PUBLISHED";
type Row = Marks & { id: number; name: string; yearId: number | null; inPlan: boolean; result: { key: ResultKey; label: string } };
type Report = { schools: Row[]; totals: Marks; subjects: Array<Marks & { name: string }> };

const TONE: Record<ResultKey, PillTone> = { NONE: "neutral", PENDING: "warning", READY: "warning", PUBLISHED: "success" };
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function OrgExamsPage() {
  const { apiPath, schoolName } = useOrgScope();
  const report = useApi<Report>(apiPath("/org-reports/exams"));
  const { data } = report;
  const title = "Exams";
  if (!data?.schools.length) return <ReportGate title={title} report={report} schools={data?.schools} cards={3} />;

  if (!data.schools.some((s) => s.inPlan)) {
    return <ReportPage title={title}><PageMessage title="Exams are not in the plan" text="Ask your ERPLMS contact to add the Exams module to see results here." /></ReportPage>;
  }
  const t = data.totals;
  if (!t.expected) {
    return <ReportPage title={title}><PageMessage title="No exam has been held yet" text="Results appear here after a school publishes an exam and its first paper is over." /></ReportPage>;
  }

  const missing = t.expected - t.entered;
  const noMarks = "No marks entered yet";
  return (
    <ReportPage
      title={title}
      summary={`${schoolName ?? "All schools"}, every exam held this year. ${missing ? `${plural(missing, "mark")} still to enter.` : "All marks are entered."}`}
    >
      <NumberCards>
        <NumberCard lead label="Average marks" value={t.average === null ? "–" : `${t.average}%`} note={t.average === null ? noMarks : `From ${plural(t.entered, "mark")} entered`} />
        <NumberCard label="Passed" value={t.passedPct === null ? "–" : `${t.passedPct}%`} note={t.passedPct === null ? noMarks : "Of all marks, at or above the pass mark"} />
        <NumberCard label="Results published" value={`${share(t.published, t.expected)}%`} note={t.published ? "Students and parents can see these" : "Students and parents see no results yet"} />
      </NumberCards>
      <SchoolReport
        title="Exam by school"
        note="A result can be published once all its marks are entered. Open a school to see its results."
        rows={data.schools}
        open="results"
        openLabel="Open results"
        columns={[
          {
            label: "Marks entered",
            number: true,
            cell: (r) => (!r.inPlan ? <Muted>Not in plan</Muted> : r.expected ? `${count(r.entered)} of ${count(r.expected)}` : <Muted>No exam yet</Muted>),
          },
          { label: "Average", number: true, cell: (r) => (r.average === null ? "–" : `${r.average}%`) },
          { label: "Passed", number: true, cell: (r) => (r.passedPct === null ? "–" : `${r.passedPct}%`) },
          { label: "Result", className: "pl-8", cell: (r) => (r.inPlan ? <StatusPill tone={TONE[r.result.key]}>{r.result.label}</StatusPill> : "–") },
        ]}
      />
      <SectionCard title="Average by subject" note="Lowest first, so you can see where students need help.">
        {data.subjects.length ? (
          <BarList
            rows={data.subjects.map((s) => ({ key: s.name, label: s.name, note: `${s.passedPct}% passed`, share: s.average ?? 0, value: `${s.average}%` }))}
          />
        ) : (
          <p className="px-5 pb-8 text-sm text-muted-foreground">{noMarks}.</p>
        )}
      </SectionCard>
    </ReportPage>
  );
}
