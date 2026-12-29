import { useSay } from "@/lib/words";
import { classAndSection } from "@/lib/class-name";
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
import { ChildPicker, useChild } from "@/components/portal/child";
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
  const w = useSay();
  const empty = !cell || cell.status === "NA" || cell.amountDue <= 0;
  const remain = cell ? (cell.remaining ?? Math.max(0, cell.amountDue - cell.amountPaid)) : 0;
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-lg border px-3 py-2.5",
        empty ? "border-dashed border-border text-muted-foreground" : cn("border-transparent", statusTone(cell!.status)),
      )}
      title={cell && !empty ? w("Paid {{paid}} of {{due}}", { paid: formatMoney(cell.amountPaid), due: formatMoney(cell.amountDue) }) : undefined}
    >
      <span className="text-xs font-medium">{label}</span>
      {empty ? (
        <span className="text-sm">—</span>
      ) : (
        <>
          <span className="text-sm font-semibold tabular-nums">₹{formatMoney(cell!.amountDue)}</span>
          <span className="text-xs">
            {cell!.status === "PARTIALLY_PAID"
              ? w("₹{{amount}} left", { amount: formatMoney(remain) })
              : w(STATUS_LABEL[cell!.status] ?? cell!.status)}
          </span>
        </>
      )}
    </div>
  );
}

/** Student/parent read-only fee status and payment ledger. */
export function MyFeesPage() {
  const w = useSay();
  const { schoolId, academicYearId, portal } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const [data, setData] = useState<MyFeesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [child, choose] = useChild(portal);
  const [paid, setPaid] = useState(0);

  useEffect(() => {
    apiGet<MyFeesResponse>(
      `/fees/me?schoolId=${schoolId}&academicYearId=${academicYearId}`,
    )
      .then((res) => {
        setData(res);
      })
      .catch((e) => {
        setData(null);
        setError(e instanceof ApiError ? e.message : w("Could not load {{what}}", { what: w("the fees") }));
      });
  }, [schoolId, academicYearId, paid]);

  const selected =
    data?.students.find((s) => s.studentId === child?.studentId) ??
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
        title={t("family.nav.my-fees")}
        description={w("What is left to pay, and every receipt.")}
        actions={
          portal?.kind === "parent" ? <ChildPicker list={portal.children} value={child?.studentId ?? null} onChange={choose} /> : undefined
        }
      />

      <FormError error={error} />

      {(data?.earlier ?? []).map((e) => (
        <div key={e.enrollmentId} className="grid gap-3">
          <p className="rounded-[12px] border bg-warning-soft px-5 py-4 text-sm text-warning-foreground">{w("₹{{amount}} of {{name}}'s fees is still unpaid from {{year}}.", { amount: formatMoney(e.outstanding), name: e.studentName, year: e.year })}</p>
          <PayOnline title={w("Pay {{year}} fees", { year: e.year })} schoolId={schoolId} enrollmentId={e.enrollmentId} name={e.studentName} schoolName={portal?.school?.schoolName ?? "School"} onPaid={() => setPaid((n) => n + 1)} />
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
                sub={`${classAndSection(selected.className, selected.sectionName)}, ${w("Roll {{roll}}", { roll: selected.rollNumber })}`}
              />
              {selected.totals.outstanding <= 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-sm font-medium text-success-foreground">
                  <CircleCheck className="size-4" />
                  {w("All fees paid")}
                </span>
              ) : null}
            </div>
            <div className="border-t border-border px-5 py-4">
              <div className="mb-2 flex justify-between text-xs text-muted-foreground">
                <span>{w("Paid so far")}</span>
                <span className="tabular-nums">{paidPct}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-chart-1" style={{ width: `${Math.min(100, paidPct)}%` }} />
              </div>
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={w("Total fees")} value={`₹${formatMoney(selected.totals.due)}`} />
            <StatCard label={w("Paid")} value={`₹${formatMoney(selected.totals.paid)}`} />
            <StatCard
              label={w("Left to pay")}
              value={`₹${formatMoney(selected.totals.outstanding)}`}
              hint={selected.totals.outstanding <= 0 ? w("Nothing due") : selected.lateFee ? w("Includes ₹{{amount}} late fee", { amount: formatMoney(selected.lateFee) }) : w("For this year")}
            />
          </div>

          <PayOnline key={selected.enrollmentId} schoolId={schoolId} enrollmentId={selected.enrollmentId} name={selected.studentName} schoolName={portal?.school?.schoolName ?? "School"} onPaid={() => setPaid((n) => n + 1)} />

          <SectionCard title={w("Fee schedule")} description={w("What is paid and what is due, month by month")} icon={CalendarDays}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {data!.months.map((m, i) => (
                <FeeTile key={m.periodKey} label={m.label} cell={selected.months[i]} />
              ))}
              <FeeTile label={w("Annual")} cell={selected.annual} />
              <FeeTile label={w("Exam")} cell={selected.exam} />
              <FeeTile label={w("Other")} cell={selected.otherSummary} />
            </div>
          </SectionCard>

          <SectionCard title={w("Payment history")} description={w("Receipts given by the school")} icon={Receipt} contentClassName="p-0">
            {!selected.history.length ? (
              <TableEmpty icon={Receipt} title={w("No payments recorded yet")} />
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
                            <span className="ml-2 rounded-full bg-info-soft px-2 py-0.5 text-xs font-medium text-info-foreground">
                              {w("Exam")}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatDate(h.paidAt)} · {w(h.modeOfPayment.replace(/_/g, " ").toLowerCase())}
                          {h.paidByName ? ` · ${w("Paid by {{name}}", { name: h.paidByName })}` : ""}
                          {h.referenceNo ? ` · ${w("Ref {{no}}", { no: h.referenceNo })}` : ""}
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
          title={w("No fee records")}
          description={w("The school has not set fees for this year yet.")}
        />
      ) : null}
    </PageStack>
  );
}
