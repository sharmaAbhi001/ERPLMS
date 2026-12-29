import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CalendarDays, CircleCheck, IndianRupee, Receipt, } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatCard } from "@/components/stat-card";
import { feeStatusTone, statusToneClass } from "@/components/status-badge";
import {
  CardGridSkeleton,
  FormError,
  PageStack,
  PersonCell,
  SectionCard,
  StatRowSkeleton,
  TableEmpty,
} from "@/components/data-kit";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { SessionCtx } from "./session-ctx";
import { cn } from "@/lib/utils";
import { PayOnline } from "./PayOnline";
import { allocationDisplayName } from "./feeReceiptPrint";

type Cell = {
  periodKey?: string;
  amountDue: number;
  amountPaid: number;
  status: string;
  remaining: number;
};

type StudentFee = {
  enrollmentId: number;
  studentId: number;
  studentName: string;
  rollNumber: string;
  className: string;
  sectionName: string;
  months: Cell[];
  annual: Cell | null;
  exam: Cell | null;
  otherSummary: Cell | null;
  totals: { due: number; paid: number; outstanding: number };
  lateFee?: number;
  history: Array<{
    id: number;
    receiptNumber: string;
    amount: string | number;
    modeOfPayment: string;
    paidAt: string;
    paidByName?: string | null;
    referenceNo?: string | null;
    examOnly: boolean;
    allocations: Array<{
      amount: string | number;
      label?: string;
      feeDue: {
        periodKey: string;
        feeLineType: string;
        classFeeLine?: { label?: string | null } | null;
      };
    }>;
  }>;
};

type MyFeesResponse = {
  months: Array<{ periodKey: string; label: string }>;
  students: StudentFee[];
  /** Still unpaid from years before this one. */
  earlier?: Array<{ enrollmentId: number; studentName: string; year: string; outstanding: number }>;
};

function formatMoney(n: number | string | null | undefined) {
  return Number(n ?? 0).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function statusTone(status: string) {
  return statusToneClass(feeStatusTone(status));
}

const STATUS_LABEL: Record<string, string> = {
  PAID: "Paid",
  PARTIALLY_PAID: "Part paid",
  PENDING: "Due",
  OVERDUE: "Overdue",
};

/** One fee period shown as a tile: label, amount and status colour. */
function FeeTile({ label, cell }: { label: string; cell: Cell | null | undefined }) {
  const empty = !cell || cell.status === "NA" || cell.amountDue <= 0;
  const remain = cell ? (cell.remaining ?? Math.max(0, cell.amountDue - cell.amountPaid)) : 0;
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-lg border px-3 py-2.5",
        empty ? "border-dashed border-border text-muted-foreground" : cn("border-transparent", statusTone(cell!.status)),
      )}
      title={cell && !empty ? `Paid ${formatMoney(cell.amountPaid)} of ${formatMoney(cell.amountDue)}` : undefined}
    >
      <span className="text-xs font-medium">{label}</span>
      {empty ? (
        <span className="text-sm">—</span>
      ) : (
        <>
          <span className="text-sm font-semibold tabular-nums">₹{formatMoney(cell!.amountDue)}</span>
          <span className="text-[11px] opacity-80">
            {cell!.status === "PARTIALLY_PAID"
              ? `₹${formatMoney(remain)} left`
              : (STATUS_LABEL[cell!.status] ?? cell!.status)}
          </span>
        </>
      )}
    </div>
  );
}

/** Student/parent read-only fee status and payment ledger. */
export function MyFeesPage() {
  const { schoolId, academicYearId, portal } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const [data, setData] = useState<MyFeesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [studentId, setStudentId] = useState<string>("");
  const [paid, setPaid] = useState(0);

  useEffect(() => {
    apiGet<MyFeesResponse>(
      `/fees/me?schoolId=${schoolId}&academicYearId=${academicYearId}`,
    )
      .then((res) => {
        setData(res);
        // After a payment the same child stays selected.
        setStudentId((now) => now || String(res.students[0]?.studentId ?? ""));
      })
      .catch((e) => {
        setData(null);
        setError(e instanceof ApiError ? e.message : "Could not load fees");
      });
  }, [schoolId, academicYearId, paid]);

  const selected =
    data?.students.find((s) => String(s.studentId) === studentId) ??
    data?.students[0] ??
    null;
  const loading = !data && !error;
  const paidPct =
    selected && selected.totals.due > 0
      ? Math.round((selected.totals.paid / selected.totals.due) * 100)
      : 0;

  return (
    <PageStack>
      <PageHeader
        icon={IndianRupee}
        title="My fees"
        description="What is left to pay, and every receipt."
        crumbs={[
          { label: t("nav.fees"), to: "../fees" },
          { label: t("nav.myFees") },
        ]}
        actions={
          data && data.students.length > 1 ? (
            <NativeSelect
              aria-label="Student"
              className="min-w-[14rem]"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            >
              {data.students.map((s) => (
                <option key={s.studentId} value={s.studentId}>
                  {s.studentName} · {s.className}
                </option>
              ))}
            </NativeSelect>
          ) : undefined
        }
      />

      <FormError error={error} />

      {(data?.earlier ?? []).map((e) => (
        <div key={e.enrollmentId} className="grid gap-3">
          <p className="rounded-[12px] border bg-warning-soft px-5 py-4 text-sm text-warning-foreground">₹{formatMoney(e.outstanding)} of {e.studentName}'s fees is still unpaid from {e.year}.</p>
          <PayOnline title={`Pay ${e.year} fees`} schoolId={schoolId} enrollmentId={e.enrollmentId} name={e.studentName} schoolName={portal?.school?.schoolName ?? "School"} onPaid={() => setPaid((n) => n + 1)} />
        </div>
      ))}

      {loading ? (
        <>
          <StatRowSkeleton count={3} />
          <CardGridSkeleton count={1} className="grid-cols-1" height="h-40" />
        </>
      ) : selected ? (
        <>
          <Card className="gap-0 py-0">
            <div className="flex flex-wrap items-center justify-between gap-4 p-5">
              <PersonCell
                name={selected.studentName}
                sub={`${selected.className}${selected.sectionName ? ` · Section ${selected.sectionName}` : ""} · Roll ${selected.rollNumber}`}
              />
              {selected.totals.outstanding <= 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-sm font-medium text-success-foreground">
                  <CircleCheck className="size-4" />
                  All fees paid
                </span>
              ) : null}
            </div>
            <div className="border-t border-border px-5 py-4">
              <div className="mb-2 flex justify-between text-xs text-muted-foreground">
                <span>Paid so far</span>
                <span className="tabular-nums">{paidPct}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-chart-1" style={{ width: `${Math.min(100, paidPct)}%` }} />
              </div>
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Total fees" value={`₹${formatMoney(selected.totals.due)}`} />
            <StatCard label="Paid" value={`₹${formatMoney(selected.totals.paid)}`} />
            <StatCard
              label="Outstanding"
              value={`₹${formatMoney(selected.totals.outstanding)}`}
              hint={selected.totals.outstanding <= 0 ? "Nothing due" : selected.lateFee ? `Includes ₹${formatMoney(selected.lateFee)} late fee` : "Left to pay this year"}
            />
          </div>

          <PayOnline key={selected.enrollmentId} schoolId={schoolId} enrollmentId={selected.enrollmentId} name={selected.studentName} schoolName={portal?.school?.schoolName ?? "School"} onPaid={() => setPaid((n) => n + 1)} />

          <SectionCard title="Fee schedule" description="Month by month status for this session" icon={CalendarDays}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {data!.months.map((m, i) => (
                <FeeTile key={m.periodKey} label={m.label} cell={selected.months[i]} />
              ))}
              <FeeTile label="Annual" cell={selected.annual} />
              <FeeTile label="Exam" cell={selected.exam} />
              <FeeTile label="Other" cell={selected.otherSummary} />
            </div>
          </SectionCard>

          <SectionCard title="Payment history" description="Receipts issued by the school" icon={Receipt} contentClassName="p-0">
            {!selected.history.length ? (
              <TableEmpty icon={Receipt} title="No payments recorded yet" />
            ) : (
              <ul className="divide-y divide-border">
                {selected.history.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 text-sm">
                    <div className="flex min-w-0 gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-foreground">
                        <Receipt className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium">
                          <span className="font-mono text-xs">{h.receiptNumber}</span>
                          {h.examOnly ? (
                            <span className="ml-2 rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-medium text-info-foreground">
                              Exam
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatDate(h.paidAt)} · {h.modeOfPayment.replace(/_/g, " ").toLowerCase()}
                          {h.paidByName ? ` · Paid by ${h.paidByName}` : ""}
                          {h.referenceNo ? ` · Ref ${h.referenceNo}` : ""}
                        </p>
                        {h.allocations.length ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {h.allocations
                              .map((a) => `${allocationDisplayName(a)} ₹${formatMoney(a.amount)}`)
                              .join(" · ")}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <p className="font-semibold tabular-nums">₹{formatMoney(h.amount)}</p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </>
      ) : data && !data.students.length ? (
        <PageEmpty
          icon={Receipt}
          title="No fee records"
          description="No fee enrolment was found for this session."
        />
      ) : null}
    </PageStack>
  );
}
