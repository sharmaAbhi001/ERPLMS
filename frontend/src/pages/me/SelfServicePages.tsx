import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  BookOpen,
  BookMarked,
  CalendarClock,
  CalendarOff,
  CalendarPlus,
  FileText,
  IndianRupee,
  Plane,
  Wallet,
} from "lucide-react";
import { apiDelete, apiGet, apiPost, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatCard } from "@/components/stat-card";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import {
  FieldGrid,
  FormDialog,
  PageStack,
  StatRowSkeleton,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { PayslipView } from "@/components/payslip-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { formatDate, formatINR } from "@/lib/format";
import { monthLabel, type Payslip } from "@/lib/payslip";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "@/pages/session/session-ctx";

/* ================================================================== */
/* Payslips                                                            */
/* ================================================================== */

export function MyPayslipsPage() {
  const [slips, setSlips] = useState<Payslip[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Payslip | null>(null);

  useEffect(() => {
    apiGet<Payslip[]>("/me/payslips")
      .then(setSlips)
      .catch((e: Error) => setError(e.message));
  }, []);

  const latest = slips?.[0];
  const ytd = useMemo(() => {
    if (!slips?.length) return { net: 0, pf: 0 };
    // Indian financial year: April to March.
    const now = new Date();
    const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const inFy = slips.filter((s) => {
      const [y, m] = (s.run?.periodKey ?? "0-0").split("-").map(Number);
      return y * 12 + m >= fyStart * 12 + 4;
    });
    return {
      net: inFy.reduce((a, s) => a + s.net, 0),
      pf: inFy.reduce((a, s) => a + s.pfEmployee + s.pfEmployer, 0),
    };
  }, [slips]);

  return (
    <PageStack>
      <PageHeader title="My payslips" description="Salary slips released by the school office" icon={Wallet} />
      {error ? (
        <PageEmpty icon={Wallet} title="Could not load payslips" description={error} />
      ) : (
        <>
          {!slips ? (
            <StatRowSkeleton count={3} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                icon={IndianRupee}
                label="Latest net pay"
                value={latest ? formatINR(latest.net) : "—"}
                hint={latest?.run ? monthLabel(latest.run.periodKey) : "No payslip yet"}
                tone="primary"
              />
              <StatCard icon={Wallet} label="Net pay this financial year" value={formatINR(ytd.net)} tone="success" />
              <StatCard
                icon={BookMarked}
                label="PF saved this year"
                value={formatINR(ytd.pf)}
                hint="Your share + school's share"
                tone="info"
              />
            </div>
          )}
          <TableCard title="Payslips">
            {!slips ? (
              <TableSkeleton rows={4} cols={5} />
            ) : !slips.length ? (
              <TableEmpty
                icon={FileText}
                title="No payslips yet"
                description="Payslips appear here once the office finalises a month's payroll."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Deductions</TableHead>
                    <TableHead className="text-right">Net pay</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {slips.map((s) => (
                    <TableRow key={s.id} className="cursor-pointer" onClick={() => setOpen(s)}>
                      <TableCell className="font-medium">{s.run ? monthLabel(s.run.periodKey) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.gross)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.deductions)}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{formatINR(s.net)}</TableCell>
                      <TableCell>
                        <StatusBadge tone={s.run?.status === "PAID" ? "success" : "info"}>
                          {s.run?.status === "PAID" ? "Paid" : "Finalised"}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost">
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCard>
        </>
      )}

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-xl">
          <SheetHeader className="border-b border-border">
            <SheetTitle>Payslip · {open?.run ? monthLabel(open.run.periodKey) : ""}</SheetTitle>
            <SheetDescription>{open?.school?.name}</SheetDescription>
          </SheetHeader>
          <div className="p-5">{open ? <PayslipView slip={open} /> : null}</div>
        </SheetContent>
      </Sheet>
    </PageStack>
  );
}

/* ================================================================== */
/* Leave                                                               */
/* ================================================================== */

type Leave = {
  id: number;
  startDate: string;
  endDate: string;
  leaveType: string;
  status: string;
  reason: string | null;
  createdAt: string;
};

export const LEAVE_TYPES = [
  { value: "CASUAL", label: "Casual leave" },
  { value: "SICK", label: "Sick leave" },
  { value: "EARNED", label: "Earned leave" },
  { value: "MATERNITY", label: "Maternity / paternity" },
  { value: "UNPAID", label: "Unpaid leave (loss of pay)" },
  { value: "OTHER", label: "Other" },
];

export function leaveTypeLabel(v: string) {
  return LEAVE_TYPES.find((t) => t.value === v)?.label ?? v;
}

export function leaveTone(status: string): StatusTone {
  if (status === "APPROVED") return "success";
  if (status === "REJECTED") return "danger";
  return "warning";
}

export function leaveDays(l: { startDate: string; endDate: string }) {
  const a = new Date(l.startDate);
  const b = new Date(l.endDate);
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1);
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function MyLeavePage() {
  const [rows, setRows] = useState<Leave[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState({ startDate: todayIso(), endDate: todayIso(), leaveType: "CASUAL", reason: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiGet<Leave[]>("/me/leave")
      .then(setRows)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const year = new Date().getFullYear();
  const stats = useMemo(() => {
    const list = rows ?? [];
    const thisYear = list.filter((l) => new Date(l.startDate).getFullYear() === year);
    const approved = thisYear.filter((l) => l.status === "APPROVED");
    return {
      pending: list.filter((l) => l.status === "PENDING").length,
      taken: approved.reduce((a, l) => a + leaveDays(l), 0),
      unpaid: approved.filter((l) => l.leaveType === "UNPAID").reduce((a, l) => a + leaveDays(l), 0),
    };
  }, [rows, year]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiPost("/me/leave", { ...form, reason: form.reason || undefined });
      toast.add({ title: "Leave request sent", type: "success" });
      setDialog(false);
      setForm({ startDate: todayIso(), endDate: todayIso(), leaveType: "CASUAL", reason: "" });
      load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not send the request");
    } finally {
      setSaving(false);
    }
  }

  async function withdraw(id: number) {
    try {
      await apiDelete(`/me/leave/${id}`);
      toast.add({ title: "Request withdrawn", type: "success" });
      load();
    } catch (err) {
      toast.add({ title: err instanceof ApiError ? err.message : "Could not withdraw", type: "error" });
    }
  }

  const noRecord = error?.toLowerCase().includes("hr record");

  return (
    <PageStack>
      <PageHeader
        title="My leave"
        description="Apply for leave and track approvals"
        icon={Plane}
        actions={
          <Button onClick={() => setDialog(true)}>
            <CalendarPlus data-icon="inline-start" />
            Apply for leave
          </Button>
        }
      />
      {error && !noRecord ? (
        <PageEmpty icon={Plane} title="Could not load leave" description={error} />
      ) : (
        <>
          {!rows ? (
            <StatRowSkeleton count={3} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard icon={CalendarClock} label="Awaiting approval" value={stats.pending} tone="warning" />
              <StatCard icon={Plane} label={`Days taken in ${year}`} value={stats.taken} tone="primary" />
              <StatCard
                icon={CalendarOff}
                label="Unpaid days"
                value={stats.unpaid}
                hint="Deducted from salary"
                tone={stats.unpaid ? "danger" : "neutral"}
              />
            </div>
          )}
          <TableCard title="Requests">
            {!rows ? (
              <TableSkeleton rows={4} cols={5} />
            ) : !rows.length ? (
              <TableEmpty icon={Plane} title="No leave requests" description="Requests you send appear here." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dates</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Days</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="whitespace-nowrap font-medium">
                        {formatDate(l.startDate)}
                        {l.endDate !== l.startDate ? ` – ${formatDate(l.endDate)}` : ""}
                      </TableCell>
                      <TableCell>{leaveTypeLabel(l.leaveType)}</TableCell>
                      <TableCell className="text-right tabular-nums">{leaveDays(l)}</TableCell>
                      <TableCell className="max-w-64 truncate text-muted-foreground">{l.reason || "—"}</TableCell>
                      <TableCell>
                        <StatusBadge tone={leaveTone(l.status)}>{l.status.toLowerCase()}</StatusBadge>
                      </TableCell>
                      <TableCell className="text-right">
                        {l.status === "PENDING" ? (
                          <Button size="sm" variant="ghost" onClick={() => void withdraw(l.id)}>
                            Withdraw
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCard>
        </>
      )}

      <FormDialog
        open={dialog}
        onOpenChange={setDialog}
        title="Apply for leave"
        description="Your request goes to the school office for approval."
        onSubmit={submit}
        submitLabel="Send request"
        saving={saving}
        error={formError}
      >
        <FieldGrid>
          <FormField label="From">
            <Input
              type="date"
              required
              value={form.startDate}
              onChange={(e) =>
                setForm({ ...form, startDate: e.target.value, endDate: form.endDate < e.target.value ? e.target.value : form.endDate })
              }
            />
          </FormField>
          <FormField label="To">
            <Input
              type="date"
              required
              min={form.startDate}
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </FormField>
        </FieldGrid>
        <FormField label="Type">
          <NativeSelect className="w-full" value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })}>
            {LEAVE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Reason (optional)">
          <Textarea rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        </FormField>
      </FormDialog>
    </PageStack>
  );
}

/* ================================================================== */
/* Library: my books                                                   */
/* ================================================================== */

export type Loan = {
  id: number;
  itemId: number;
  title: string;
  author: string | null;
  accessionNumber: string | null;
  borrowerType: "STUDENT" | "STAFF";
  borrowerName: string;
  borrowerDetail: string;
  studentEnrollmentId: number | null;
  borrowerUserId: number | null;
  issuedAt: string;
  dueAt: string;
  returnedAt: string | null;
  returnCondition: string | null;
  overdue: boolean;
  overdueDays: number;
};

export function loanStatus(l: Loan): { tone: StatusTone; label: string } {
  if (l.returnedAt) return { tone: l.returnCondition === "LOST" ? "danger" : "muted", label: l.returnCondition === "LOST" ? "Lost" : "Returned" };
  if (l.overdue) return { tone: "danger", label: `Overdue ${l.overdueDays}d` };
  const days = Math.ceil((new Date(l.dueAt).getTime() - Date.now()) / 86_400_000);
  if (days <= 2) return { tone: "warning", label: days <= 0 ? "Due today" : `Due in ${days}d` };
  return { tone: "success", label: "On loan" };
}

export function MyLibraryPage() {
  const { portal } = useOutletContext<SessionCtx>();
  const [data, setData] = useState<{ loans: Loan[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiGet<{ loans: Loan[] }>("/me/library")
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);
  const loans = data?.loans ?? [];
  const active = loans.filter((l) => !l.returnedAt);
  const history = loans.filter((l) => l.returnedAt);
  const isParent = portal?.kind === "parent";

  return (
    <PageStack>
      <PageHeader
        title={isParent ? "Library books" : "My books"}
        description={isParent ? "Books your children have borrowed" : "Books you have borrowed from the school library"}
        icon={BookOpen}
      />
      {error ? (
        <PageEmpty icon={BookOpen} title="Could not load your books" description={error} />
      ) : (
        <>
          {!data ? (
            <StatRowSkeleton count={3} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard icon={BookOpen} label="On loan now" value={active.length} tone="primary" />
              <StatCard
                icon={CalendarClock}
                label="Overdue"
                value={active.filter((l) => l.overdue).length}
                tone={active.some((l) => l.overdue) ? "danger" : "neutral"}
                hint="Please return these soon"
              />
              <StatCard icon={BookMarked} label="Borrowed before" value={history.length} tone="info" />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {!data
              ? null
              : active.map((l) => {
                  const st = loanStatus(l);
                  return (
                    <div
                      key={l.id}
                      className={cn(
                        "flex gap-3 rounded-xl border bg-card p-4 shadow-xs",
                        l.overdue ? "border-destructive/40" : "border-border",
                      )}
                    >
                      <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <BookOpen className="size-5" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{l.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[l.author, l.accessionNumber].filter(Boolean).join(" · ")}
                        </p>
                        {isParent ? <p className="truncate text-xs text-muted-foreground">{l.borrowerName}</p> : null}
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">Due {formatDate(l.dueAt)}</span>
                          <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                        </div>
                      </div>
                    </div>
                  );
                })}
          </div>
          {data && !active.length ? (
            <PageEmpty icon={BookOpen} title="No books on loan" description="Visit the library to borrow a book." />
          ) : null}
          {history.length ? (
            <TableCard title="History">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Book</TableHead>
                    {isParent ? <TableHead>Child</TableHead> : null}
                    <TableHead>Borrowed</TableHead>
                    <TableHead>Returned</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((l) => {
                    const st = loanStatus(l);
                    return (
                      <TableRow key={l.id}>
                        <TableCell className="font-medium">{l.title}</TableCell>
                        {isParent ? <TableCell>{l.borrowerName}</TableCell> : null}
                        <TableCell>{formatDate(l.issuedAt)}</TableCell>
                        <TableCell>{formatDate(l.returnedAt)}</TableCell>
                        <TableCell>
                          <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableCard>
          ) : null}
        </>
      )}
    </PageStack>
  );
}
