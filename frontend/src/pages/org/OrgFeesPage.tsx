import { NumberCard, NumberCards, PageMessage, SectionCard } from "@/components/portal/portal-kit";
import { BarList, Muted, ReportGate, ReportPage, SchoolReport, Share } from "@/components/portal/report-kit";
import { formatINR } from "@/lib/format";
import { count, plural } from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";

type Row = {
  id: number; name: string; yearId: number | null; inPlan: boolean; hasFees: boolean;
  due: number; collected: number; pct: number | null; toCollect: number; overdue: number; outstanding: number; studentsOwing: number;
};
type Report = {
  day: string;
  today: string;
  month: { key: string; name: string };
  schools: Row[];
  totals: { due: number; collected: number; pct: number | null; toCollect: number; overdue: number; outstanding: number; studentsOwing: number };
  ages: Array<{ monthsLate: number; amount: number; students: number }>;
};

const AGE = ["This month", "1 month late", "2 months late", "3 or more months late"];

export function OrgFeesPage() {
  const { apiPath, schoolName } = useOrgScope();
  const report = useApi<Report>(apiPath("/org-reports/fees"));
  const { data } = report;
  const title = "Fees";
  if (!data?.schools.length) return <ReportGate title={title} report={report} schools={data?.schools} cards={4} />;

  const where = schoolName ?? "all schools";
  if (!data.schools.some((s) => s.inPlan)) {
    return <ReportPage title={title}><PageMessage title="Fees are not in your plan" text="Ask your ERPLMS contact to add the Fees module to see collections here." /></ReportPage>;
  }
  if (!data.schools.some((s) => s.hasFees)) {
    return (
      <ReportPage title={title} summary={`Showing ${where}`}>
        <PageMessage title="No fees are due yet" text="Fees appear here once a school sets its fee plan and adds students." />
      </ReportPage>
    );
  }

  const t = data.totals;
  const month = data.month.name;
  const none = (r: Row) => (!r.inPlan ? "Not in plan" : r.hasFees ? "Nothing due yet" : "No fees set up");
  const money = (r: Row, amount: number) => (r.inPlan && r.hasFees ? formatINR(amount) : <Muted>{none(r)}</Muted>);

  return (
    <ReportPage
      title={title}
      summary={t.outstanding > 0 ? `${plural(t.studentsOwing, "student")} in ${where} ${t.studentsOwing === 1 ? "has" : "have"} fees to pay.` : `Every fee due up to ${month} is paid in ${where}.`}
    >
      <NumberCards>
        <NumberCard
          lead
          label={data.day === data.today ? "Collected this month" : `Collected for ${month}`}
          value={formatINR(t.collected)}
          note={t.pct === null ? `No fees are due yet in ${month}` : `${t.pct}% of ${formatINR(t.due)} due in ${month}`}
        />
        <NumberCard label="Still to collect" value={formatINR(t.toCollect)} note={t.toCollect > 0 ? `Unpaid fees of ${month}` : `All ${month} fees are paid`} />
        <NumberCard label="Overdue from past months" value={formatINR(t.overdue)} note={t.overdue > 0 ? `Due before ${month} and not paid` : "Nothing is late"} />
        <NumberCard label="Total outstanding" value={formatINR(t.outstanding)} note={`${month} and past months together`} />
      </NumberCards>
      <SchoolReport
        title="Collection by school"
        note={`Collected is the share of ${month} fees already due that has been paid. Open a school to see which students owe.`}
        rows={data.schools}
        open="fees/reports"
        openLabel="Open fees"
        totals
        columns={[
          { label: `Due in ${month}`, number: true, cell: (r) => money(r, r.due), total: formatINR(t.due) },
          { label: "Collected", className: "pl-8", cell: (r) => <Share value={r.pct} none="–" />, total: t.pct === null ? "–" : <Share value={t.pct} none="–" /> },
          { label: "Past months", number: true, cell: (r) => (r.hasFees ? formatINR(r.overdue) : "–"), total: formatINR(t.overdue) },
          { label: "Total outstanding", number: true, cell: (r) => (r.hasFees ? formatINR(r.outstanding) : "–"), total: formatINR(t.outstanding) },
        ]}
      />
      <SectionCard title="Outstanding by age" note="How long unpaid fees have been waiting. Older fees are harder to collect.">
        {t.outstanding > 0 ? (
          <BarList
            valueWidth="min-w-24"
            rows={data.ages.map((a) => ({
              key: String(a.monthsLate),
              label: AGE[a.monthsLate]!,
              note: a.students ? plural(a.students, "student") : "Nobody",
              share: (a.amount / t.outstanding) * 100,
              value: formatINR(a.amount),
            }))}
          />
        ) : (
          <p className="px-5 pb-8 text-sm text-muted-foreground">Nothing is unpaid. All {count(data.schools.length)} schools are up to date.</p>
        )}
      </SectionCard>
    </ReportPage>
  );
}
