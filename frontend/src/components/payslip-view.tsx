import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { DEDUCTIONS, EARNINGS, monthLabel, printPayslip, type Payslip } from "@/lib/payslip";
import { formatINR } from "@/lib/format";

const rs = (n: number) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Lines({ title, rows, slip, total, totalLabel }: {
  title: string;
  rows: Array<{ key: keyof Payslip; label: string }>;
  slip: Payslip;
  total: number;
  totalLabel: string;
}) {
  const shown = rows.filter((r) => Number(slip[r.key]) > 0);
  return (
    <div className="flex flex-col rounded-xl border border-border">
      <p className="border-b border-border bg-muted/40 px-4 py-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </p>
      <dl className="flex flex-1 flex-col gap-2 px-4 py-3 text-sm">
        {shown.length ? (
          shown.map((r) => (
            <div key={r.key} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="font-medium tabular-nums">{rs(Number(slip[r.key]))}</dd>
            </div>
          ))
        ) : (
          <p className="text-muted-foreground">None</p>
        )}
      </dl>
      <div className="flex justify-between border-t border-border px-4 py-2.5 text-sm font-semibold">
        <span>{totalLabel}</span>
        <span className="tabular-nums">{rs(total)}</span>
      </div>
    </div>
  );
}

/** Full payslip on screen, with a print button. */
export function PayslipView({ slip, hidePrint }: { slip: Payslip; hidePrint?: boolean }) {
  const e = slip.employee;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold tracking-tight">
            {e.firstName} {e.lastName}
          </p>
          <p className="text-sm text-muted-foreground">
            {[e.employeeCode, e.designation, e.department].filter(Boolean).join(" · ")}
          </p>
        </div>
        {!hidePrint ? (
          <Button variant="outline" size="sm" onClick={() => printPayslip(slip)}>
            <Printer data-icon="inline-start" />
            Print / PDF
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-4">
        <div>
          <p className="text-xs text-muted-foreground">Month</p>
          <p className="font-medium">{slip.run ? monthLabel(slip.run.periodKey) : "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Paid days</p>
          <p className="font-medium tabular-nums">
            {slip.paidDays} / {slip.daysInMonth}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Loss of pay</p>
          <p className="font-medium tabular-nums">{slip.lopDays} days</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">UAN</p>
          <p className="font-medium">{e.uan || "—"}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Lines title="Earnings" rows={EARNINGS} slip={slip} total={slip.gross} totalLabel="Gross" />
        <Lines title="Deductions" rows={DEDUCTIONS} slip={slip} total={slip.deductions} totalLabel="Total" />
      </div>

      <div className="flex items-center justify-between rounded-xl bg-primary px-5 py-4 text-primary-foreground">
        <span className="text-sm font-medium">Net pay</span>
        <span className="text-2xl font-semibold tabular-nums">{formatINR(slip.net)}</span>
      </div>
      {slip.pfEmployer || slip.remarks ? (
        <>
          <Separator />
          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
            {slip.pfEmployer ? (
              <p>Employer PF contribution {rs(slip.pfEmployer)} is paid by the school and not deducted.</p>
            ) : null}
            {slip.remarks ? <p>Remarks: {slip.remarks}</p> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
