import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BadgePercent,
  Banknote,
  CircleCheck,
  Download,
  Info,
  Printer,
  Receipt,
  Search,
  Undo2,
  Wallet,
} from "lucide-react";
import { apiGet, apiPost, apiPatch, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatCard } from "@/components/stat-card";
import { feeStatusTone, statusToneClass } from "@/components/status-badge";
import {
  CountLabel,
  FieldGrid,
  FormDialog,
  FormError,
  PageStack,
  PersonCell,
  SearchInput,
  StatRowSkeleton,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { formatDate, formatINR } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { SENT_EVENT, sendOrKeep, unsent, useOutbox } from "@/lib/outbox";
import { useSay } from "@/lib/words";
import type { SessionCtx } from "./session-ctx";
import { cn } from "@/lib/utils";
import {
  allocationDisplayName,
  printFeeReceipt,
  RECEIPT_PRINT_OPTIONS,
  type ReceiptPrintFormat,
  type FeeReceiptPrintData,
} from "./feeReceiptPrint";

type StructureListItem = {
  classId: number;
  className: string;
  classCode: string;
};

type Cell = {
  periodKey?: string;
  amountDue: number;
  amountPaid: number;
  status: string;
  remaining: number;
};

type BoardStudent = {
  enrollmentId: number;
  studentId: number;
  studentName: string;
  rollNumber: string;
  sectionId?: number;
  sectionName?: string;
  hasAssignment: boolean;
  months: Cell[];
  annual: Cell | null;
  exam: Cell | null;
  otherSummary: Cell | null;
  totals: { due: number; paid: number; outstanding: number };
};

type BoardResponse = {
  class: { id: number; className: string; classCode: string };
  sections: Array<{ id: number; sectionName: string; sectionCode: string }>;
  months: Array<{ periodKey: string; label: string }>;
  students: BoardStudent[];
};

type PayResult = {
  payment: {
    id: number;
    receiptNumber: string;
    amount: string | number;
    paidAt: string;
    modeOfPayment: string;
    paidByName?: string | null;
    referenceNo?: string | null;
    notes?: string | null;
    examOnly?: boolean;
  };
  appliedAmount: number;
  unappliedAmount: number;
  allocations: Array<{
    amount: number;
    periodKey: string;
    feeLineType: string;
    label?: string;
  }>;
  studentName: string;
  rollNumber: string;
  className: string;
  sectionName?: string | null;
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  schoolLogo?: string | null;
  gstin?: string | null;
  receiptPrintFormat?: ReceiptPrintFormat;
  receiptCopies?: number;
  outstandingAfter: number;
  boardRow?: BoardStudent;
};

type FeePrintSettings = {
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  schoolLogo?: string | null;
  gstin?: string | null;
  receiptPrintFormat: ReceiptPrintFormat;
  receiptCopies: number;
};

type HistoryPayment = {
  id: number;
  receiptNumber: string;
  amount: string | number;
  unappliedAmount: string | number;
  modeOfPayment: string;
  paidAt: string;
  paidByName?: string | null;
  referenceNo?: string | null;
  notes?: string | null;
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
};

function formatMoney(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function statusTone(status: string) {
  return statusToneClass(feeStatusTone(status));
}

function CellBadge({ cell }: { cell: Cell | null | undefined }) {
  if (!cell || cell.status === "NA" || cell.amountDue <= 0) {
    return <span className="text-xs text-muted-foreground/60">—</span>;
  }
  const remain = cell.remaining ?? Math.max(0, cell.amountDue - cell.amountPaid);
  return (
    <div
      className={cn(
        "inline-flex min-w-[4.5rem] flex-col items-center rounded-md px-2 py-1 text-xs leading-tight",
        statusTone(cell.status),
      )}
      title={`Paid ${formatMoney(cell.amountPaid)} / Due ${formatMoney(cell.amountDue)} · Left ${formatMoney(remain)}`}
    >
      <span className="font-semibold tabular-nums">
        {cell.status === "PAID" ? formatMoney(cell.amountPaid) : formatMoney(remain)}
      </span>
      <span className="opacity-75">
        {cell.status === "PAID" ? "Paid" : cell.status === "PARTIALLY_PAID" ? "Left" : "Due"}
      </span>
    </div>
  );
}

function exportBoardCsv(board: BoardResponse) {
  const headers = [
    "Student",
    "Roll",
    "Section",
    ...board.months.map((m) => m.label),
    "Annual paid/due",
    "Exam paid/due",
    "Other paid/due",
    "Total due",
    "Total paid",
    "Outstanding",
  ];
  const cellTxt = (c: Cell | null | undefined) =>
    c && c.amountDue > 0 ? `${c.amountPaid}/${c.amountDue}` : "";
  const lines = [headers.join(",")];
  for (const s of board.students) {
    const row = [
      s.studentName,
      s.rollNumber,
      s.sectionName ?? "",
      ...s.months.map((m) => cellTxt(m)),
      cellTxt(s.annual),
      cellTxt(s.exam),
      cellTxt(s.otherSummary),
      String(s.totals.due),
      String(s.totals.paid),
      String(s.totals.outstanding),
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
    lines.push(row.join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `fees-${board.class.classCode}-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Excel-style fee collection: enter one amount → auto month allocation → receipt ledger. */
export function FeePaymentPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  // Class teachers get this board read-only for their own class; only accounts staff collect.
  const canCollect = useAuth().hasPermission("school.fees.manage");
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  const w = useSay();
  const saved = unsent(useOutbox((o) => o.items)).filter((i) => i.kind === "fee");
  /** Money already taken for this student that the school's books do not show yet. */
  const notSent = (enrollmentId: number) => saved.filter((i) => i.subject === `fee:${enrollmentId}`).reduce((sum, i) => sum + (i.about.amount ?? 0), 0);
  const deepClassId = searchParams.get("classId");
  const deepEnrollmentId = searchParams.get("enrollmentId");
  const deepOpened = useRef<string | null>(null);
  const [classList, setClassList] = useState<StructureListItem[]>([]);
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [payTarget, setPayTarget] = useState<BoardStudent | null>(null);
  const [examTarget, setExamTarget] = useState<BoardStudent | null>(null);
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState("CASH");
  const [paidByName, setPaidByName] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<PayResult | null>(null);

  const [ledgerStudent, setLedgerStudent] = useState<BoardStudent | null>(null);
  const [history, setHistory] = useState<HistoryPayment[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [concAmount, setConcAmount] = useState("");
  const [concReason, setConcReason] = useState("Sibling / staff waiver");
  const [printSettings, setPrintSettings] = useState<FeePrintSettings | null>(null);
  const [printFormat, setPrintFormat] = useState<ReceiptPrintFormat>("THERMAL_80");
  const [printOverride, setPrintOverride] = useState<ReceiptPrintFormat | "">("");

  useEffect(() => {
    apiGet<FeePrintSettings>(`/fees/settings?schoolId=${schoolId}`)
      .then((s) => {
        setPrintSettings(s);
        setPrintFormat(s.receiptPrintFormat ?? "THERMAL_80");
      })
      .catch(() => undefined);
  }, [schoolId]);

  useEffect(() => {
    apiGet<StructureListItem[]>(
      `/fees/class-structures?schoolId=${schoolId}&academicYearId=${academicYearId}`,
    )
      .then((data) => {
        setClassList(data);
        if (deepClassId && data.some((c) => String(c.classId) === deepClassId)) {
          setClassId(deepClassId);
        } else if (!classId && data.length) {
          setClassId(String(data[0].classId));
        }
      })
      .catch(() => setClassList([]));
  }, [schoolId, academicYearId]);

  const [oldBoard, setOldBoard] = useState(false);
  const boardRef = useRef(board);
  boardRef.current = board;

  // "Open to print" in the saved list may point at another class than the one on screen.
  useEffect(() => {
    if (deepClassId) setClassId(deepClassId);
  }, [deepClassId]);

  const loadBoard = useCallback(async () => {
    if (!classId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        schoolId: String(schoolId),
        academicYearId: String(academicYearId),
        classId,
      });
      if (q.trim()) qs.set("q", q.trim());
      if (sectionId) qs.set("sectionId", sectionId);
      const data = await apiGet<BoardResponse>(`/fees/payments/board?${qs}`);
      setBoard(data);
      setOldBoard(false);
    } catch (e) {
      // Without internet the list on screen stays, so fees can still be taken.
      if (e instanceof ApiError && e.status === 0 && String(boardRef.current?.class.id) === classId) {
        setOldBoard(true);
        return;
      }
      setBoard(null);
      setError(e instanceof ApiError ? e.message : "Failed to load board");
    } finally {
      setLoading(false);
    }
  }, [schoolId, academicYearId, classId, q, sectionId]);

  useEffect(() => {
    void loadBoard();
    // Payments that waited on this device have just reached the school.
    const again = () => void loadBoard();
    window.addEventListener(SENT_EVENT, again);
    return () => window.removeEventListener(SENT_EVENT, again);
  }, [loadBoard]);

  useEffect(() => {
    setSectionId("");
  }, [classId]);

  const students = useMemo(() => {
    const all = board?.students ?? [];
    if (!oldBoard) return all;
    const text = q.trim().toLowerCase();
    return all.filter((s) => (!sectionId || String(s.sectionId) === sectionId) && (!text || `${s.studentName} ${s.rollNumber}`.toLowerCase().includes(text)));
  }, [board, oldBoard, q, sectionId]);

  async function openLedger(s: BoardStudent) {
    setLedgerStudent(s);
    setHistoryLoading(true);
    try {
      const data = await apiGet<HistoryPayment[]>(
        `/fees/payments/history?schoolId=${schoolId}&enrollmentId=${s.enrollmentId}`,
      );
      setHistory(data);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => {
    if (!deepEnrollmentId || deepOpened.current === deepEnrollmentId || !students.length) return;
    const match = students.find((s) => String(s.enrollmentId) === deepEnrollmentId);
    if (!match) return;
    deepOpened.current = deepEnrollmentId;
    void openLedger(match);
  }, [deepEnrollmentId, students]);

  function resetPayForm() {
    setPaidByName("");
    setReferenceNo("");
    setNotes("");
    setPayError(null);
  }

  async function submitPay(examOnly: boolean) {
    const target = examOnly ? examTarget : payTarget;
    if (!target) return;
    setPayBusy(true);
    setPayError(null);
    try {
      const reply = await sendOrKeep<PayResult>({
        kind: "fee",
        path: examOnly ? "/fees/payments/exam" : "/fees/payments",
        subject: `fee:${target.enrollmentId}`,
        about: { name: target.studentName, amount: Number(amount) },
        link: `${pathname}?classId=${classId}&enrollmentId=${target.enrollmentId}`,
        body: {
          schoolId,
          studentEnrollmentId: target.enrollmentId,
          amount: Number(amount),
          modeOfPayment: mode,
          notes: notes || undefined,
          paidByName: paidByName || undefined,
          referenceNo: referenceNo || undefined,
        },
      });
      if (!reply.sent) {
        toast.add({ title: w("Saved on this device. The receipt comes when the internet is back."), type: "warning" });
        resetPayForm();
        setAmount("");
        setExamTarget(null);
        setPayTarget(null);
        return;
      }
      const result = reply.data;
      setLastReceipt(result);
      setPrintOverride("");
      resetPayForm();
      setAmount("");
      if (examOnly) setExamTarget(null);
      else setPayTarget(null);
      if (result.boardRow) {
        setBoard((prev) =>
          prev
            ? {
                ...prev,
                students: prev.students.map((s) =>
                  s.enrollmentId === result.boardRow!.enrollmentId ? result.boardRow! : s,
                ),
              }
            : prev,
        );
      }
      void loadBoard();
    } catch (e) {
      setPayError(e instanceof ApiError ? e.message : "Payment failed");
    } finally {
      setPayBusy(false);
    }
  }

  function toPrintData(r: PayResult, format: ReceiptPrintFormat): FeeReceiptPrintData {
    return {
      receiptNumber: r.payment.receiptNumber,
      schoolName: r.schoolName || printSettings?.schoolName || "",
      schoolAddress: r.schoolAddress ?? printSettings?.schoolAddress,
      schoolPhone: r.schoolPhone ?? printSettings?.schoolPhone,
      schoolEmail: r.schoolEmail ?? printSettings?.schoolEmail,
      schoolLogo: r.schoolLogo ?? printSettings?.schoolLogo,
      gstin: r.gstin ?? printSettings?.gstin,
      studentName: r.studentName,
      rollNumber: r.rollNumber,
      className: r.className,
      sectionName: r.sectionName,
      amount: r.payment.amount,
      appliedAmount: r.appliedAmount,
      unappliedAmount: r.unappliedAmount,
      modeOfPayment: r.payment.modeOfPayment,
      paidByName: r.payment.paidByName,
      referenceNo: r.payment.referenceNo,
      paidAt: r.payment.paidAt,
      notes: r.payment.notes,
      outstandingAfter: r.outstandingAfter,
      examOnly: r.payment.examOnly,
      allocations: r.allocations,
      format,
      copies: printSettings?.receiptCopies ?? r.receiptCopies ?? 1,
    };
  }

  function handlePrintReceipt(r: PayResult, format?: ReceiptPrintFormat) {
    printFeeReceipt(toPrintData(r, format ?? (printOverride || printFormat)));
  }

  async function savePrintFormat(next: ReceiptPrintFormat) {
    setPrintFormat(next);
    try {
      const saved = await apiPatch<FeePrintSettings>("/fees/settings", {
        schoolId,
        receiptPrintFormat: next,
      });
      setPrintSettings((prev) => ({ ...(prev ?? saved), ...saved, receiptPrintFormat: next }));
    } catch {
      /* keep local selection so cashier can still print this session */
    }
  }

  // Live search: push the typed text to the server query after a short pause.
  useEffect(() => {
    const id = window.setTimeout(() => setQ(search), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const totals = useMemo(
    () =>
      students.reduce(
        (acc, s) => ({
          due: acc.due + s.totals.due,
          paid: acc.paid + s.totals.paid,
          outstanding: acc.outstanding + s.totals.outstanding,
          pending: acc.pending + (s.totals.outstanding > 0 ? 1 : 0),
        }),
        { due: 0, paid: 0, outstanding: 0, pending: 0 },
      ),
    [students],
  );
  const collectedPct = totals.due > 0 ? Math.round((totals.paid / totals.due) * 100) : 0;
  const activeTarget = payTarget ?? examTarget;
  const isExam = !!examTarget && !payTarget;

  const payDialogFields = (
    <>
      {activeTarget && notSent(activeTarget.enrollmentId) ? (
        <p role="status" className="rounded-[8px] bg-warning-soft px-4 py-3 text-sm text-warning-foreground">
          {w("{{amount}} was already taken from this student on this device and is not sent yet. Do not take it again.", { amount: formatINR(notSent(activeTarget.enrollmentId)) })}
        </p>
      ) : null}
      {activeTarget ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
          <PersonCell
            name={activeTarget.studentName}
            sub={`Roll ${activeTarget.rollNumber}${activeTarget.sectionName ? ` · ${activeTarget.sectionName}` : ""}`}
          />
          <div className="text-right">
            <p className="text-xs text-muted-foreground">{isExam ? "Exam due" : "Outstanding"}</p>
            <p className="text-lg font-semibold tabular-nums text-warning-foreground">
              ₹{formatMoney(isExam ? activeTarget.exam?.remaining : activeTarget.totals.outstanding)}
            </p>
          </div>
        </div>
      ) : null}
      <FieldGrid>
        <FormField label="Amount paid">
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
              ₹
            </span>
            <Input
              type="number"
              min="0.01"
              step="0.01"
              className="pl-7 text-base font-semibold tabular-nums"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
            />
          </div>
        </FormField>
        <FormField label="Payment mode">
          <NativeSelect className="w-full" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="CASH">Cash</option>
            <option value="ONLINE">Online / UPI</option>
            <option value="CHEQUE">Cheque</option>
            <option value="CREDIT_CARD">Credit card</option>
            <option value="DEBIT_CARD">Debit card</option>
          </NativeSelect>
        </FormField>
        <FormField label="Paid by (name)">
          <Input
            placeholder="Father / Guardian name"
            value={paidByName}
            onChange={(e) => setPaidByName(e.target.value)}
          />
        </FormField>
        <FormField label="Reference / UPI / Cheque no.">
          <Input
            placeholder="Txn id or cheque number"
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
          />
        </FormField>
      </FieldGrid>
      <FormField label="Notes">
        <Input placeholder="Optional" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </FormField>
      {!isExam ? (
        <p className="flex items-start gap-2 rounded-lg bg-info-soft px-3 py-2 text-xs text-info-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          The amount is applied to the annual fee first, then to each month's other fees and tuition,
          oldest month first.
        </p>
      ) : null}
    </>
  );

  const sectionName = sectionId
    ? board?.sections.find((s) => String(s.id) === sectionId)?.sectionName
    : undefined;

  return (
    <PageStack>
      <PageHeader
        icon={Banknote}
        title={canCollect ? "Fee collection" : "Class fees"}
        description={
          canCollect
            ? "Pick a class, find the student and record what they paid. Receipts are kept in each student's ledger."
            : "Read-only view of fee status for your class. Payments are recorded by the accounts office."
        }
        crumbs={[
          { label: t("nav.fees"), to: "../fees" },
          { label: t("nav.feePayments") },
        ]}
        actions={
          <>
            <div className="flex items-center gap-2">
              <Printer className="size-4 text-muted-foreground" />
              <NativeSelect
                aria-label="Receipt printer"
                className="min-w-[10rem]"
                value={printFormat}
                onChange={(e) => void savePrintFormat(e.target.value as ReceiptPrintFormat)}
              >
                {RECEIPT_PRINT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!board?.students.length}
              onClick={() => board && exportBoardCsv(board)}
            >
              <Download data-icon="inline-start" />
              Export CSV
            </Button>
          </>
        }
      />

      {loading && !board ? (
        <StatRowSkeleton />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Students"
            value={students.length.toLocaleString("en-IN")}
            hint={board ? `${board.class.className}${sectionName ? ` · ${sectionName}` : ""}` : undefined}
          />
          <StatCard
            label="Total billed"
            value={formatINR(totals.due, true)}
            hint="For the whole year"
          />
          <StatCard
            label="Collected"
            value={formatINR(totals.paid, true)}
            hint={`${collectedPct}% of billed`}
          />
          <StatCard
            label="Outstanding"
            value={formatINR(totals.outstanding, true)}
            hint={`${totals.pending} student${totals.pending === 1 ? "" : "s"} with dues`}
          />
        </div>
      )}

      {classList.length ? (
        <div className="flex flex-wrap gap-2">
          {classList.map((c) => {
            const active = String(c.classId) === classId;
            return (
              <button
                key={c.classId}
                type="button"
                onClick={() => setClassId(String(c.classId))}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {c.className}
              </button>
            );
          })}
        </div>
      ) : null}

      <TableCard
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder="Search name or roll number" />
            <NativeSelect
              aria-label="Section"
              className="min-w-[9rem]"
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
            >
              <option value="">All sections</option>
              {(board?.sections ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  Section {s.sectionName}
                </option>
              ))}
            </NativeSelect>
            <div className="ml-auto flex items-center gap-3">
              {loading && board ? <Spinner className="size-4 text-muted-foreground" /> : null}
              <CountLabel count={students.length} noun="student" />
            </div>
          </>
        }
        footer={
          board ? (
            <>
              <span className="flex flex-wrap items-center gap-3">
                <Legend className="bg-success-soft" label="Paid" />
                <Legend className="bg-warning-soft" label="Part paid" />
                <Legend className="bg-destructive-soft" label="Due" />
              </span>
              <span>Click a student's name to open their ledger.</span>
            </>
          ) : undefined
        }
      >
        {error ? (
          <div className="p-5">
            <FormError error={error} />
          </div>
        ) : loading && !board ? (
          <TableSkeleton rows={8} cols={8} avatar />
        ) : !classList.length ? (
          <TableEmpty
            icon={Wallet}
            title="No fee plans yet"
            description="Set up fee plans for your classes first, then come back here to collect fees."
          />
        ) : board ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="sticky left-0 z-10 min-w-[13rem] bg-muted">Student</TableHead>
                {board.months.map((m) => (
                  <TableHead key={m.periodKey} className="text-center">
                    {m.label}
                  </TableHead>
                ))}
                <TableHead className="text-center">Annual</TableHead>
                <TableHead className="text-center">Exam</TableHead>
                <TableHead className="text-center">Other</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {students.map((s) => (
                <TableRow key={s.enrollmentId} className="group">
                  <TableCell className="sticky left-0 z-10 bg-card group-hover:bg-muted/50">
                    <button
                      type="button"
                      className="block text-left hover:[&_p:first-child]:text-primary"
                      onClick={() => void openLedger(s)}
                    >
                      <PersonCell
                        name={s.studentName}
                        sub={
                          <>
                            Roll {s.rollNumber}
                            {s.sectionName ? ` · ${s.sectionName}` : ""}
                            {notSent(s.enrollmentId) ? <span className="block font-medium text-warning-foreground">{w("{{amount}} taken, not sent yet", { amount: formatINR(notSent(s.enrollmentId)) })}</span> : null}
                            {!s.hasAssignment ? (
                              <span className="ml-1.5 font-medium text-warning-foreground">· No fee plan</span>
                            ) : null}
                          </>
                        }
                      />
                    </button>
                  </TableCell>
                  {s.months.map((m) => (
                    <TableCell key={m.periodKey} className="text-center">
                      <CellBadge cell={m} />
                    </TableCell>
                  ))}
                  <TableCell className="text-center">
                    <CellBadge cell={s.annual} />
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex flex-col items-center gap-1">
                      <CellBadge cell={s.exam} />
                      {canCollect && s.exam && s.exam.remaining > 0 ? (
                        <button
                          type="button"
                          className="text-xs font-medium text-primary hover:underline"
                          onClick={() => {
                            setExamTarget(s);
                            setAmount(String(s.exam!.remaining));
                            resetPayForm();
                          }}
                        >
                          Pay exam
                        </button>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <CellBadge cell={s.otherSummary} />
                  </TableCell>
                  <TableCell className="text-right">
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        s.totals.outstanding > 0 ? "text-foreground" : "text-success-foreground",
                      )}
                    >
                      {s.totals.outstanding > 0 ? `₹${formatMoney(s.totals.outstanding)}` : "Cleared"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    {canCollect ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={s.totals.outstanding <= 0}
                      onClick={() => {
                        setPayTarget(s);
                        setAmount(s.totals.outstanding > 0 ? String(s.totals.outstanding) : "");
                        resetPayForm();
                      }}
                    >
                      Collect
                    </Button>
                    ) : (
                      <Button type="button" size="sm" variant="ghost" onClick={() => void openLedger(s)}>
                        View
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        {board && !loading && !students.length ? (
          <TableEmpty
            icon={Search}
            title="No students found"
            description={q ? `Nothing matches "${q}". Try another name or roll number.` : "No students are enrolled in this class or section."}
          />
        ) : null}
      </TableCard>

      <FormDialog
        open={!!payTarget || !!examTarget}
        onOpenChange={(o) => {
          if (!o) {
            setPayTarget(null);
            setExamTarget(null);
          }
        }}
        title={isExam ? "Collect exam fee" : "Collect fee"}
        description={
          isExam
            ? "Exam fees are paid on their own and do not take from monthly dues."
            : "Enter the amount received. The system splits it across the dues."
        }
        onSubmit={(e) => {
          e.preventDefault();
          if (!amount || Number(amount) <= 0) {
            setPayError("Enter an amount greater than zero.");
            return;
          }
          void submitPay(isExam);
        }}
        submitLabel={isExam ? "Record exam payment" : "Record payment"}
        saving={payBusy}
        error={payError}
      >
        {payDialogFields}
      </FormDialog>

      <Dialog open={!!lastReceipt} onOpenChange={(o) => !o && setLastReceipt(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="items-center text-center">
            <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-success-soft text-success-foreground">
              <CircleCheck className="size-6" />
            </span>
            <DialogTitle>Payment recorded</DialogTitle>
            <DialogDescription>
              Receipt <span className="font-mono">{lastReceipt?.payment.receiptNumber}</span>
            </DialogDescription>
          </DialogHeader>
          {lastReceipt ? (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Applied</p>
                  <p className="text-lg font-semibold tabular-nums">₹{formatMoney(lastReceipt.appliedAmount)}</p>
                  {lastReceipt.unappliedAmount > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      ₹{formatMoney(lastReceipt.unappliedAmount)} not applied
                    </p>
                  ) : null}
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Still outstanding</p>
                  <p className="text-lg font-semibold tabular-nums">₹{formatMoney(lastReceipt.outstandingAfter)}</p>
                </div>
              </div>
              {lastReceipt.allocations.length ? (
                <div className="rounded-lg border border-border">
                  <p className="border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
                    Split across
                  </p>
                  <ul className="max-h-40 divide-y divide-border overflow-auto">
                    {lastReceipt.allocations.map((a, i) => (
                      <li key={i} className="flex justify-between gap-2 px-3 py-1.5 text-xs">
                        <span>{allocationDisplayName(a)}</span>
                        <span className="font-medium tabular-nums">₹{formatMoney(a.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <FormField label="Print size (this copy)">
                <NativeSelect
                  className="w-full"
                  value={printOverride || printFormat}
                  onChange={(e) => setPrintOverride(e.target.value as ReceiptPrintFormat)}
                >
                  {RECEIPT_PRINT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLastReceipt(null)}>
              Done
            </Button>
            <Button type="button" onClick={() => lastReceipt && handlePrintReceipt(lastReceipt)}>
              <Printer data-icon="inline-start" />
              Print receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={!!ledgerStudent} onOpenChange={(o) => !o && setLedgerStudent(null)}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md">
          <SheetHeader className="border-b border-border">
            <SheetTitle>{ledgerStudent?.studentName}</SheetTitle>
            <SheetDescription>
              Roll {ledgerStudent?.rollNumber}
              {ledgerStudent?.sectionName ? ` · Section ${ledgerStudent.sectionName}` : ""}
            </SheetDescription>
            {ledgerStudent ? (
              <div className="mt-3 grid grid-cols-3 gap-2">
                <LedgerFigure label="Billed" value={ledgerStudent.totals.due} />
                <LedgerFigure label="Paid" value={ledgerStudent.totals.paid} tone="text-success-foreground" />
                <LedgerFigure
                  label="Outstanding"
                  value={ledgerStudent.totals.outstanding}
                  tone={ledgerStudent.totals.outstanding > 0 ? "text-warning-foreground" : undefined}
                />
              </div>
            ) : null}
          </SheetHeader>
          <div className="space-y-5 p-4">
            {canCollect && ledgerStudent && ledgerStudent.totals.outstanding > 0 ? (
              <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
                <div className="flex items-center gap-2">
                  <BadgePercent className="size-4 text-primary" />
                  <p className="text-sm font-medium">Concession / waiver</p>
                </div>
                <div className="grid grid-cols-[7rem_1fr] gap-2">
                  <Input
                    type="number"
                    placeholder="Amount"
                    value={concAmount}
                    onChange={(e) => setConcAmount(e.target.value)}
                  />
                  <Input
                    placeholder="Reason"
                    value={concReason}
                    onChange={(e) => setConcReason(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!concAmount || Number(concAmount) <= 0}
                  onClick={async () => {
                    if (!ledgerStudent) return;
                    try {
                      await apiPost("/fees/concessions", {
                        schoolId,
                        studentEnrollmentId: ledgerStudent.enrollmentId,
                        amount: Number(concAmount),
                        reason: concReason,
                      });
                      toast.add({ title: "Concession applied", type: "success" });
                      setConcAmount("");
                      await loadBoard();
                    } catch (e) {
                      toast.add({
                        title: e instanceof ApiError ? e.message : "Concession failed",
                        type: "error",
                      });
                    }
                  }}
                >
                  Apply concession
                </Button>
              </div>
            ) : null}

            <div className="space-y-3">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Payment history
              </p>
              {historyLoading ? (
                <div className="space-y-3" aria-busy="true">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="space-y-2 rounded-lg border border-border p-3">
                      <div className="flex justify-between">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-4 w-16" />
                      </div>
                      <Skeleton className="h-3 w-40" />
                      <Skeleton className="h-3 w-3/4" />
                    </div>
                  ))}
                </div>
              ) : !history.length ? (
                <PageEmpty icon={Receipt} title="No payments yet." />
              ) : (
                history.map((h) => (
                  <div key={h.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-medium">{h.receiptNumber}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatDate(h.paidAt)} · {h.modeOfPayment.replace(/_/g, " ").toLowerCase()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {h.examOnly ? (
                          <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-medium text-info-foreground">
                            Exam
                          </span>
                        ) : null}
                        <p className="font-semibold tabular-nums">₹{formatMoney(h.amount)}</p>
                      </div>
                    </div>
                    {h.paidByName || h.referenceNo ? (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {h.paidByName ? `Paid by ${h.paidByName}` : ""}
                        {h.paidByName && h.referenceNo ? " · " : ""}
                        {h.referenceNo ? `Ref ${h.referenceNo}` : ""}
                      </p>
                    ) : null}
                    {h.allocations.length ? (
                      <ul className="mt-2 space-y-0.5 border-t border-border pt-2 text-xs text-muted-foreground">
                        {h.allocations.map((a, i) => (
                          <li key={i} className="flex justify-between gap-2">
                            <span>{allocationDisplayName(a)}</span>
                            <span className="tabular-nums">₹{formatMoney(a.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="mt-3 flex gap-2">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          printFeeReceipt({
                            receiptNumber: h.receiptNumber,
                            schoolName: printSettings?.schoolName || lastReceipt?.schoolName || "",
                            schoolAddress: printSettings?.schoolAddress,
                            schoolPhone: printSettings?.schoolPhone,
                            schoolEmail: printSettings?.schoolEmail,
                            schoolLogo: printSettings?.schoolLogo,
                            gstin: printSettings?.gstin,
                            studentName: ledgerStudent?.studentName ?? "",
                            rollNumber: ledgerStudent?.rollNumber ?? "",
                            className: board?.class.className ?? "",
                            sectionName: ledgerStudent?.sectionName,
                            amount: h.amount,
                            appliedAmount: Number(h.amount) - Number(h.unappliedAmount || 0),
                            unappliedAmount: h.unappliedAmount,
                            modeOfPayment: h.modeOfPayment,
                            paidByName: h.paidByName,
                            referenceNo: h.referenceNo,
                            paidAt: h.paidAt,
                            notes: h.notes,
                            examOnly: h.examOnly,
                            allocations: h.allocations.map((a) => ({
                              feeLineType: a.feeDue.feeLineType,
                              periodKey: a.feeDue.periodKey,
                              amount: a.amount,
                              label: allocationDisplayName(a),
                            })),
                            format: printFormat,
                            copies: printSettings?.receiptCopies ?? 1,
                          });
                        }}
                      >
                        <Printer data-icon="inline-start" />
                        Reprint
                      </Button>
                      {canCollect ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={async () => {
                          if (!ledgerStudent) return;
                          try {
                            await apiPost("/fees/refunds", {
                              schoolId,
                              studentEnrollmentId: ledgerStudent.enrollmentId,
                              feePaymentId: h.id,
                              amount: Number(h.amount),
                              reason: "Refund to parent",
                            });
                            toast.add({ title: "Refund recorded", type: "success" });
                            await loadBoard();
                          } catch (e) {
                            toast.add({
                              title: e instanceof ApiError ? e.message : "Refund failed",
                              type: "error",
                            });
                          }
                        }}
                      >
                        <Undo2 data-icon="inline-start" />
                        Refund
                      </Button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </PageStack>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-2.5 rounded-sm", className)} />
      {label}
    </span>
  );
}

function LedgerFigure({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-lg bg-muted/50 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-sm font-semibold tabular-nums", tone)}>₹{formatMoney(value)}</p>
    </div>
  );
}
