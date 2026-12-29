import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  ArrowLeft,
  BadgeIndianRupee,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  IdCard,
  Lock,
  Pencil,
  Plane,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatCard } from "@/components/stat-card";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import {
  CodeChip,
  FieldGrid,
  FieldGroupLabel,
  FormDialog,
  PageStack,
  PersonCell,
  SearchInput,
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
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDate, formatINR } from "@/lib/format";
import { monthLabel, type Payslip } from "@/lib/payslip";
import { LEAVE_TYPES, leaveDays, leaveTone, leaveTypeLabel } from "@/pages/me/SelfServicePages";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "./session-ctx";

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/* ================================================================== */
/* Types                                                               */
/* ================================================================== */

type LeaveRow = {
  id: number;
  employeeId: number;
  startDate: string;
  endDate: string;
  leaveType: string;
  status: string;
  reason: string | null;
  employee?: { id: number; firstName: string; lastName: string; designation: string; employeeCode: string | null };
};

type Employee = {
  id: number;
  userId: number | null;
  employeeCode: string | null;
  employeeType: "TEACHING" | "NON_TEACHING";
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  department: string | null;
  designation: string;
  joinDate: string | null;
  status: string;
  basicPay: number;
  hra: number;
  da: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowance: number;
  pfApplicable: boolean;
  uan: string | null;
  pan: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
  ifsc: string | null;
  monthlyGross: number;
  pendingLeave: number;
  leaveRequests?: LeaveRow[];
};

type EmployeesResponse = {
  employees: Employee[];
  directory: { teachers: number; staff: number; notSynced: number };
};

type PfSettings = {
  pfEnabled: boolean;
  pfEmployeeRate: number;
  pfEmployerRate: number;
  pfWageCeiling: number;
  pfCapAtCeiling: boolean;
};

type Totals = { employees: number; gross: number; deductions: number; net: number; pfEmployee: number; pfEmployer: number };
type Run = {
  id: number;
  periodKey: string;
  status: "DRAFT" | "FINALIZED" | "PAID";
  notes: string | null;
  finalizedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  totals: Totals;
};
type RunDetail = Run & { items: Payslip[] };

function runTone(s: string): StatusTone {
  if (s === "PAID") return "success";
  if (s === "FINALIZED") return "info";
  return "warning";
}
const runLabel = (s: string) => (s === "PAID" ? "Paid" : s === "FINALIZED" ? "Finalised" : "Draft");

/** Same PF rule as the server (payroll.calc.ts), for live previews only. */
function previewPf(basic: number, da: number, pf: PfSettings | null, applicable: boolean) {
  if (!pf || !pf.pfEnabled || !applicable) return { employee: 0, employer: 0 };
  const wage = basic + da;
  const w = pf.pfCapAtCeiling ? Math.min(wage, pf.pfWageCeiling) : wage;
  return { employee: Math.round((w * pf.pfEmployeeRate) / 100), employer: Math.round((w * pf.pfEmployerRate) / 100) };
}

function usePfSettings(schoolId: number) {
  const [pf, setPf] = useState<PfSettings | null>(null);
  const reload = useCallback(() => {
    apiGet<PfSettings>(`/ops/payroll/settings?schoolId=${schoolId}`)
      .then(setPf)
      .catch(() => setPf({ pfEnabled: true, pfEmployeeRate: 12, pfEmployerRate: 12, pfWageCeiling: 15000, pfCapAtCeiling: true }));
  }, [schoolId]);
  useEffect(reload, [reload]);
  return { pf, setPf, reload };
}

/* ================================================================== */
/* HR                                                                  */
/* ================================================================== */

const MONEY_KEYS = ["basicPay", "da", "hra", "conveyance", "specialAllowance", "otherAllowance"] as const;
const MONEY_LABEL: Record<(typeof MONEY_KEYS)[number], string> = {
  basicPay: "Basic pay",
  da: "Dearness allowance (DA)",
  hra: "House rent allowance (HRA)",
  conveyance: "Conveyance",
  specialAllowance: "Special allowance",
  otherAllowance: "Other allowance",
};

type EmpForm = Record<string, string | boolean>;

function emptyEmployee(): EmpForm {
  return {
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    department: "",
    designation: "",
    employeeType: "NON_TEACHING",
    employeeCode: "",
    joinDate: "",
    status: "ACTIVE",
    basicPay: "0",
    da: "0",
    hra: "0",
    conveyance: "0",
    specialAllowance: "0",
    otherAllowance: "0",
    pfApplicable: true,
    uan: "",
    pan: "",
    bankName: "",
    bankAccountNo: "",
    ifsc: "",
  };
}

function toForm(e: Employee): EmpForm {
  return {
    firstName: e.firstName,
    lastName: e.lastName,
    email: e.email ?? "",
    phone: e.phone ?? "",
    department: e.department ?? "",
    designation: e.designation,
    employeeType: e.employeeType,
    employeeCode: e.employeeCode ?? "",
    joinDate: e.joinDate ? e.joinDate.slice(0, 10) : "",
    status: e.status,
    basicPay: String(e.basicPay),
    da: String(e.da),
    hra: String(e.hra),
    conveyance: String(e.conveyance),
    specialAllowance: String(e.specialAllowance),
    otherAllowance: String(e.otherAllowance),
    pfApplicable: e.pfApplicable,
    uan: e.uan ?? "",
    pan: e.pan ?? "",
    bankName: e.bankName ?? "",
    bankAccountNo: e.bankAccountNo ?? "",
    ifsc: e.ifsc ?? "",
  };
}

function fromForm(f: EmpForm) {
  const s = (k: string) => String(f[k] ?? "").trim();
  const opt = (k: string) => s(k) || null;
  return {
    firstName: s("firstName"),
    lastName: s("lastName"),
    email: opt("email"),
    phone: opt("phone"),
    department: opt("department"),
    designation: s("designation"),
    employeeType: s("employeeType"),
    employeeCode: opt("employeeCode"),
    joinDate: opt("joinDate"),
    status: s("status"),
    ...Object.fromEntries(MONEY_KEYS.map((k) => [k, Number(s(k)) || 0])),
    pfApplicable: Boolean(f.pfApplicable),
    uan: opt("uan"),
    pan: opt("pan")?.toUpperCase() ?? null,
    bankName: opt("bankName"),
    bankAccountNo: opt("bankAccountNo"),
    ifsc: opt("ifsc")?.toUpperCase() ?? null,
  };
}

function EmployeeDialog({
  open,
  onOpenChange,
  schoolId,
  employee,
  pf,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  schoolId: number;
  employee: Employee | null;
  pf: PfSettings | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<EmpForm>(emptyEmployee());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setForm(employee ? toForm(employee) : emptyEmployee());
      setError(null);
    }
  }, [open, employee]);

  const num = (k: string) => Number(form[k]) || 0;
  const gross = MONEY_KEYS.reduce((a, k) => a + num(k), 0);
  const pfAmt = previewPf(num("basicPay"), num("da"), pf, Boolean(form.pfApplicable));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = fromForm(form);
      if (employee) await apiPatch(`/ops/hr/employees/${employee.id}`, body);
      else await apiPost("/ops/hr/employees", { ...body, schoolId });
      toast.add({ title: employee ? "Employee updated" : "Employee added", type: "success" });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      setError(errMsg(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  }

  const text = (k: string, label: string, props: Record<string, unknown> = {}) => (
    <FormField label={label}>
      <Input value={String(form[k] ?? "")} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} />
    </FormField>
  );

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={employee ? `${employee.firstName} ${employee.lastName}` : "Add employee"}
      description={employee?.userId ? "Linked to a staff login: they see their own payslips and leave." : undefined}
      onSubmit={submit}
      submitLabel={employee ? "Save changes" : "Add employee"}
      saving={saving}
      error={error}
      size="lg"
    >
      <FieldGroupLabel>Profile</FieldGroupLabel>
      <FieldGrid>
        {text("firstName", "First name", { required: true })}
        {text("lastName", "Last name", { required: true })}
        {text("designation", "Designation", { required: true })}
        {text("department", "Department")}
        <FormField label="Type">
          <NativeSelect className="w-full" value={String(form.employeeType)} onChange={(e) => setForm({ ...form, employeeType: e.target.value })}>
            <option value="TEACHING">Teaching</option>
            <option value="NON_TEACHING">Non-teaching</option>
          </NativeSelect>
        </FormField>
        <FormField label="Status">
          <NativeSelect className="w-full" value={String(form.status)} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive (no salary)</option>
            <option value="EXITED">Left the school</option>
          </NativeSelect>
        </FormField>
        {text("employeeCode", "Employee code", { placeholder: "Auto if empty" })}
        {text("joinDate", "Joining date", { type: "date" })}
        {text("email", "Email", { type: "email" })}
        {text("phone", "Phone")}
      </FieldGrid>

      <FieldGroupLabel>Monthly salary structure (₹)</FieldGroupLabel>
      <FieldGrid>
        {MONEY_KEYS.map((k) => (
          <FormField key={k} label={MONEY_LABEL[k]}>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={String(form[k])}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
            />
          </FormField>
        ))}
      </FieldGrid>
      <label className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
        <span>
          <span className="block text-sm font-medium">Provident fund applies</span>
          <span className="block text-xs text-muted-foreground">
            {pf?.pfEnabled
              ? `${pf.pfEmployeeRate}% of basic + DA${pf.pfCapAtCeiling ? `, capped at ₹${pf.pfWageCeiling.toLocaleString("en-IN")}` : ""}`
              : "PF is switched off for the school"}
          </span>
        </span>
        <Switch checked={Boolean(form.pfApplicable)} onCheckedChange={(v) => setForm({ ...form, pfApplicable: v })} />
      </label>
      <div className="grid grid-cols-3 gap-3 rounded-xl bg-muted/50 p-4 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">Gross / month</p>
          <p className="font-semibold tabular-nums">{formatINR(gross)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Employee PF</p>
          <p className="font-semibold tabular-nums">{formatINR(pfAmt.employee)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Take-home (approx.)</p>
          <p className="font-semibold tabular-nums text-primary">{formatINR(gross - pfAmt.employee)}</p>
        </div>
      </div>

      <FieldGroupLabel>Bank & statutory</FieldGroupLabel>
      <FieldGrid>
        {text("bankName", "Bank name")}
        {text("bankAccountNo", "Account number", { inputMode: "numeric" })}
        {text("ifsc", "IFSC")}
        {text("pan", "PAN")}
        {text("uan", "UAN (PF number)")}
      </FieldGrid>
    </FormDialog>
  );
}

function LeaveDialog({
  open,
  onOpenChange,
  employees,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  employees: Employee[];
  onSaved: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ employeeId: "", startDate: today, endDate: today, leaveType: "CASUAL", reason: "", status: "APPROVED" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiPost("/ops/hr/leave", { ...form, employeeId: Number(form.employeeId), reason: form.reason || undefined });
      toast.add({ title: "Leave recorded", type: "success" });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      setError(errMsg(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Record leave"
      description="Approved unpaid leave is deducted as loss of pay in that month's payroll."
      onSubmit={submit}
      submitLabel="Save"
      saving={saving}
      error={error}
    >
      <FormField label="Employee">
        <NativeSelect className="w-full" required value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
          <option value="">Choose…</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.firstName} {e.lastName} · {e.designation}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FieldGrid>
        <FormField label="From">
          <Input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </FormField>
        <FormField label="To">
          <Input type="date" required min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
        </FormField>
        <FormField label="Type">
          <NativeSelect className="w-full" value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })}>
            {LEAVE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Status">
          <NativeSelect className="w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="APPROVED">Approved</option>
            <option value="PENDING">Pending</option>
          </NativeSelect>
        </FormField>
      </FieldGrid>
      <FormField label="Reason (optional)">
        <Textarea rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
      </FormField>
    </FormDialog>
  );
}

export function HrPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const canManage = useAuth().hasPermission("school.hr.manage");
  const [data, setData] = useState<EmployeesResponse | null>(null);
  const [leave, setLeave] = useState<LeaveRow[] | null>(null);
  const [leaveFilter, setLeaveFilter] = useState("PENDING");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [editing, setEditing] = useState<Employee | null>(null);
  const [dialog, setDialog] = useState(false);
  const [leaveDialog, setLeaveDialog] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const { pf } = usePfSettings(schoolId);

  const load = useCallback(() => {
    apiGet<EmployeesResponse>(`/ops/hr/employees?schoolId=${schoolId}`)
      .then(setData)
      .catch(() => setData({ employees: [], directory: { teachers: 0, staff: 0, notSynced: 0 } }));
  }, [schoolId]);
  const loadLeave = useCallback(() => {
    apiGet<LeaveRow[]>(`/ops/hr/leave?schoolId=${schoolId}${leaveFilter ? `&status=${leaveFilter}` : ""}`)
      .then(setLeave)
      .catch(() => setLeave([]));
  }, [schoolId, leaveFilter]);
  useEffect(load, [load]);
  useEffect(loadLeave, [loadLeave]);

  async function sync() {
    setSyncing(true);
    try {
      const r = await apiPost<{ created: number; linked: number }>("/ops/hr/employees/sync", { schoolId });
      toast.add({
        title: r.created || r.linked ? `Added ${r.created}, linked ${r.linked}` : "Everyone is already in HR",
        type: "success",
      });
      load();
    } catch (err) {
      toast.add({ title: errMsg(err, "Sync failed"), type: "error" });
    } finally {
      setSyncing(false);
    }
  }

  async function decide(id: number, status: "APPROVED" | "REJECTED") {
    try {
      await apiPatch(`/ops/hr/leave/${id}`, { status });
      toast.add({ title: status === "APPROVED" ? "Leave approved" : "Leave rejected", type: "success" });
      loadLeave();
      load();
    } catch (err) {
      toast.add({ title: errMsg(err, "Could not update"), type: "error" });
    }
  }

  const employees = data?.employees ?? [];
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return employees.filter(
      (e) =>
        (!type || e.employeeType === type) &&
        (!term || `${e.firstName} ${e.lastName} ${e.designation} ${e.employeeCode ?? ""}`.toLowerCase().includes(term)),
    );
  }, [employees, q, type]);
  const active = employees.filter((e) => e.status === "ACTIVE");
  const noSalary = active.filter((e) => e.monthlyGross <= 0).length;
  const pending = employees.reduce((a, e) => a + e.pendingLeave, 0);

  return (
    <PageStack>
      <PageHeader
        title="HR"
        description="Employees, salary structures and leave"
        icon={IdCard}
        actions={
          canManage ? (
            <>
              <Button variant="outline" onClick={() => void sync()} disabled={syncing}>
                {syncing ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
                Sync teachers & staff
                {data?.directory.notSynced ? (
                  <span className="ml-1 rounded-full bg-primary/15 px-1.5 text-xs tabular-nums text-primary">
                    {data.directory.notSynced}
                  </span>
                ) : null}
              </Button>
              <Button
                onClick={() => {
                  setEditing(null);
                  setDialog(true);
                }}
              >
                <UserPlus data-icon="inline-start" />
                Add employee
              </Button>
            </>
          ) : undefined
        }
      />

      {!data ? (
        <StatRowSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            icon={Users}
            label="Active employees"
            value={active.length}
            hint={`${active.filter((e) => e.employeeType === "TEACHING").length} teaching · ${active.filter((e) => e.employeeType !== "TEACHING").length} non-teaching`}
          />
          <StatCard
            icon={BadgeIndianRupee}
            label="Monthly salary bill"
            value={formatINR(active.reduce((a, e) => a + e.monthlyGross, 0), true)}
            hint="Gross, before PF"
            tone="success"
          />
          <StatCard
            icon={Wallet}
            label="Missing salary"
            value={noSalary}
            hint="Active, with no structure"
            tone={noSalary ? "warning" : "neutral"}
          />
          <StatCard icon={Plane} label="Leave to approve" value={pending} tone={pending ? "info" : "neutral"} />
        </div>
      )}

      <Tabs defaultValue="employees" className="gap-5">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="leave">
            Leave
            {pending ? (
              <span className="ml-1 rounded-full bg-primary/15 px-1.5 text-xs tabular-nums text-primary">{pending}</span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="employees">
          <TableCard
            toolbar={
              <>
                <SearchInput value={q} onChange={setQ} placeholder="Search name, code or designation" />
                <NativeSelect aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="">Teaching & non-teaching</option>
                  <option value="TEACHING">Teaching</option>
                  <option value="NON_TEACHING">Non-teaching</option>
                </NativeSelect>
              </>
            }
          >
            {!data ? (
              <TableSkeleton rows={6} cols={6} avatar />
            ) : !filtered.length ? (
              <TableEmpty
                icon={Users}
                title={employees.length ? "No one matches" : "No employees yet"}
                description={employees.length ? "Try a different search." : "Use “Sync teachers & staff” to bring everyone in."}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Gross / month</TableHead>
                    <TableHead>PF</TableHead>
                    <TableHead>Bank</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? <TableHead /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell>
                        <PersonCell
                          name={`${e.firstName} ${e.lastName}`}
                          sub={[e.employeeCode, e.designation].filter(Boolean).join(" · ")}
                        />
                      </TableCell>
                      <TableCell>{e.employeeType === "TEACHING" ? "Teaching" : "Non-teaching"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {e.monthlyGross > 0 ? formatINR(e.monthlyGross) : <span className="text-warning-foreground">Not set</span>}
                      </TableCell>
                      <TableCell>
                        {e.pfApplicable ? (
                          <span className="text-sm">{e.uan ? <CodeChip>{e.uan}</CodeChip> : "Yes"}</span>
                        ) : (
                          <span className="text-muted-foreground">No</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {e.bankAccountNo ? `${e.bankName ?? "Bank"} ·· ${e.bankAccountNo.slice(-4)}` : "—"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={e.status === "ACTIVE" ? "success" : "muted"}>{e.status.toLowerCase()}</StatusBadge>
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditing(e);
                              setDialog(true);
                            }}
                          >
                            <Pencil data-icon="inline-start" />
                            Edit
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCard>
        </TabsContent>

        <TabsContent value="leave">
          <TableCard
            actions={
              canManage ? (
                <Button variant="outline" onClick={() => setLeaveDialog(true)}>
                  <Plus data-icon="inline-start" />
                  Record leave
                </Button>
              ) : undefined
            }
            title="Leave requests"
            toolbar={
              <div className="flex gap-1 rounded-lg bg-muted p-1">
                {[
                  ["PENDING", "Pending"],
                  ["APPROVED", "Approved"],
                  ["REJECTED", "Rejected"],
                  ["", "All"],
                ].map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setLeaveFilter(v)}
                    className={cn(
                      "rounded-md px-3 py-1 text-sm font-medium",
                      leaveFilter === v ? "bg-background shadow-xs" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            {!leave ? (
              <TableSkeleton rows={4} cols={5} />
            ) : !leave.length ? (
              <TableEmpty icon={Plane} title="No leave requests" description="Requests sent from the staff portal appear here." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Days</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? <TableHead /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leave.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell>
                        <PersonCell
                          name={`${l.employee?.firstName ?? ""} ${l.employee?.lastName ?? ""}`}
                          sub={l.employee?.designation}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(l.startDate)}
                        {l.endDate.slice(0, 10) !== l.startDate.slice(0, 10) ? ` – ${formatDate(l.endDate)}` : ""}
                      </TableCell>
                      <TableCell>
                        <span className={cn(l.leaveType === "UNPAID" && "font-medium text-destructive")}>
                          {leaveTypeLabel(l.leaveType)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{leaveDays(l)}</TableCell>
                      <TableCell className="max-w-56 truncate text-muted-foreground">{l.reason || "—"}</TableCell>
                      <TableCell>
                        <StatusBadge tone={leaveTone(l.status)}>{l.status.toLowerCase()}</StatusBadge>
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right whitespace-nowrap">
                          {l.status === "PENDING" ? (
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="ghost" onClick={() => void decide(l.id, "REJECTED")}>
                                Reject
                              </Button>
                              <Button size="sm" onClick={() => void decide(l.id, "APPROVED")}>
                                Approve
                              </Button>
                            </div>
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCard>
        </TabsContent>
      </Tabs>

      <EmployeeDialog open={dialog} onOpenChange={setDialog} schoolId={schoolId} employee={editing} pf={pf} onSaved={load} />
      <LeaveDialog
        open={leaveDialog}
        onOpenChange={setLeaveDialog}
        employees={active}
        onSaved={() => {
          loadLeave();
          load();
        }}
      />
    </PageStack>
  );
}

/* ================================================================== */
/* Payroll                                                             */
/* ================================================================== */

function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function PfSettingsDialog({
  open,
  onOpenChange,
  schoolId,
  pf,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  schoolId: number;
  pf: PfSettings | null;
  onSaved: (p: PfSettings) => void;
}) {
  const [f, setF] = useState<PfSettings | null>(pf);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) setF(pf);
  }, [open, pf]);
  if (!f) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await apiPut<PfSettings>("/ops/payroll/settings", { schoolId, ...f });
      onSaved(saved);
      toast.add({ title: "PF settings saved", type: "success" });
      onOpenChange(false);
    } catch (err) {
      setError(errMsg(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Provident fund (PF)"
      description="Used for new and recalculated payroll runs. Finalised runs keep their numbers."
      onSubmit={submit}
      submitLabel="Save"
      saving={saving}
      error={error}
    >
      <label className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
        <span className="text-sm font-medium">Deduct PF</span>
        <Switch checked={f.pfEnabled} onCheckedChange={(v) => setF({ ...f, pfEnabled: v })} />
      </label>
      <FieldGrid>
        <FormField label="Employee share (%)">
          <Input type="number" min={0} max={100} step="0.01" value={f.pfEmployeeRate} onChange={(e) => setF({ ...f, pfEmployeeRate: Number(e.target.value) })} />
        </FormField>
        <FormField label="Employer share (%)">
          <Input type="number" min={0} max={100} step="0.01" value={f.pfEmployerRate} onChange={(e) => setF({ ...f, pfEmployerRate: Number(e.target.value) })} />
        </FormField>
        <FormField label="Wage ceiling (₹ / month)">
          <Input type="number" min={0} value={f.pfWageCeiling} onChange={(e) => setF({ ...f, pfWageCeiling: Number(e.target.value) })} />
        </FormField>
      </FieldGrid>
      <label className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
        <span>
          <span className="block text-sm font-medium">Cap PF wage at the ceiling</span>
          <span className="block text-xs text-muted-foreground">
            PF is worked out on basic + DA, up to the ceiling (statutory default ₹15,000).
          </span>
        </span>
        <Switch checked={f.pfCapAtCeiling} onCheckedChange={(v) => setF({ ...f, pfCapAtCeiling: v })} />
      </label>
    </FormDialog>
  );
}

function ItemDialog({
  item,
  onClose,
  onSaved,
}: {
  item: Payslip | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState({ lopDays: "0", bonus: "0", otherDeductions: "0", remarks: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (item) {
      setF({
        lopDays: String(item.lopDays),
        bonus: String(item.bonus),
        otherDeductions: String(item.otherDeductions),
        remarks: item.remarks ?? "",
      });
      setError(null);
    }
  }, [item]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setSaving(true);
    setError(null);
    try {
      await apiPatch(`/ops/payroll/items/${item.id}`, {
        lopDays: Number(f.lopDays) || 0,
        bonus: Number(f.bonus) || 0,
        otherDeductions: Number(f.otherDeductions) || 0,
        remarks: f.remarks.trim() || null,
      });
      toast.add({ title: "Payslip updated", type: "success" });
      onClose();
      onSaved();
    } catch (err) {
      setError(errMsg(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormDialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title={item ? `${item.employee.firstName} ${item.employee.lastName}` : ""}
      description="Earnings are pro-rated by paid days. PF is recalculated."
      onSubmit={submit}
      submitLabel="Update payslip"
      saving={saving}
      error={error}
    >
      <FieldGrid>
        <FormField label={`Loss-of-pay days (of ${item?.daysInMonth ?? 30})`}>
          <Input type="number" min={0} max={item?.daysInMonth ?? 31} step="0.5" value={f.lopDays} onChange={(e) => setF({ ...f, lopDays: e.target.value })} />
        </FormField>
        <FormField label="Bonus / arrears (₹)">
          <Input type="number" min={0} step="0.01" value={f.bonus} onChange={(e) => setF({ ...f, bonus: e.target.value })} />
        </FormField>
        <FormField label="Other deductions (₹)">
          <Input type="number" min={0} step="0.01" value={f.otherDeductions} onChange={(e) => setF({ ...f, otherDeductions: e.target.value })} />
        </FormField>
      </FieldGrid>
      <FormField label="Remarks (shown on the payslip)">
        <Textarea rows={2} value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} />
      </FormField>
    </FormDialog>
  );
}

function downloadBankSheet(run: RunDetail) {
  const rows = [
    ["Employee code", "Name", "Bank", "Account number", "IFSC", "Net pay"],
    ...run.items.map((i) => [
      i.employee.employeeCode ?? "",
      `${i.employee.firstName} ${i.employee.lastName}`,
      i.employee.bankName ?? "",
      i.employee.bankAccountNo ?? "",
      i.employee.ifsc ?? "",
      i.net.toFixed(2),
    ]),
  ];
  const csv = rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `salary-${run.periodKey}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function RunDetailView({
  runId,
  canManage,
  onBack,
  onChanged,
}: {
  runId: number;
  canManage: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [run, setRun] = useState<RunDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"delete" | "final" | null>(null);
  const [edit, setEdit] = useState<Payslip | null>(null);
  const [slip, setSlip] = useState<Payslip | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(() => {
    apiGet<RunDetail>(`/ops/payroll/${runId}`)
      .then(setRun)
      .catch(() => setRun(null));
  }, [runId]);
  useEffect(load, [load]);

  async function act(key: string, fn: () => Promise<unknown>, ok: string, after?: () => void) {
    setBusy(key);
    try {
      await fn();
      toast.add({ title: ok, type: "success" });
      if (after) after();
      else load();
      onChanged();
    } catch (err) {
      toast.add({ title: errMsg(err, "Action failed"), type: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function openSlip(item: Payslip) {
    try {
      setSlip(await apiGet<Payslip>(`/ops/payroll/items/${item.id}/payslip`));
    } catch (err) {
      toast.add({ title: errMsg(err, "Could not open payslip"), type: "error" });
    }
  }

  const items = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (run?.items ?? []).filter(
      (i) => !term || `${i.employee.firstName} ${i.employee.lastName} ${i.employee.employeeCode ?? ""}`.toLowerCase().includes(term),
    );
  }, [run, q]);

  if (!run) {
    return (
      <PageStack>
        <StatRowSkeleton count={4} />
        <TableSkeleton rows={6} cols={6} />
      </PageStack>
    );
  }
  const draft = run.status === "DRAFT";

  return (
    <PageStack>
      <PageHeader
        title={`Payroll · ${monthLabel(run.periodKey)}`}
        description={
          run.status === "PAID"
            ? `Paid on ${formatDate(run.paidAt)}`
            : run.status === "FINALIZED"
              ? `Finalised on ${formatDate(run.finalizedAt)} · payslips are visible to staff`
              : "Draft · check the numbers, then finalise to release payslips"
        }
        icon={Wallet}
        actions={
          <>
            <Button variant="ghost" onClick={onBack}>
              <ArrowLeft data-icon="inline-start" />
              All runs
            </Button>
            <Button variant="outline" onClick={() => downloadBankSheet(run)}>
              <Download data-icon="inline-start" />
              Bank sheet
            </Button>
            {canManage && draft ? (
              <>
                <Button
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => void act("recalc", () => apiPost(`/ops/payroll/${run.id}/recalculate`), "Recalculated")}
                >
                  {busy === "recalc" ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
                  Recalculate
                </Button>
                <Button
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() => setConfirming("delete")}
                >
                  <Trash2 data-icon="inline-start" />
                  Delete
                </Button>
                <Button
                  disabled={!!busy}
                  onClick={() => setConfirming("final")}
                >
                  {busy === "final" ? <Spinner data-icon="inline-start" /> : <Lock data-icon="inline-start" />}
                  Finalise
                </Button>
                <AlertDialog open={confirming != null} onOpenChange={(open) => !open && setConfirming(null)}>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        {confirming === "delete"
                          ? `Delete the draft for ${monthLabel(run.periodKey)}?`
                          : `Finalise payroll for ${monthLabel(run.periodKey)}?`}
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        {confirming === "delete"
                          ? "The draft and its payslips are removed. You can generate it again later."
                          : "Payslips are locked and released to staff. This can't be undone."}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        variant={confirming === "delete" ? "destructive" : "default"}
                        onClick={() => {
                          const kind = confirming;
                          setConfirming(null);
                          if (kind === "delete") {
                            void act("delete", () => apiDelete(`/ops/payroll/${run.id}`), "Draft deleted", onBack);
                          } else if (kind === "final") {
                            void act("final", () => apiPost(`/ops/payroll/${run.id}/finalize`), "Payroll finalised");
                          }
                        }}
                      >
                        {confirming === "delete" ? "Delete draft" : "Finalise"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </>
            ) : null}
            {canManage && run.status === "FINALIZED" ? (
              <Button
                disabled={!!busy}
                onClick={() => void act("pay", () => apiPost(`/ops/payroll/${run.id}/pay`), "Marked as paid")}
              >
                {busy === "pay" ? <Spinner data-icon="inline-start" /> : <CheckCircle2 data-icon="inline-start" />}
                Mark as paid
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Users} label="Employees" value={run.totals.employees} />
        <StatCard icon={BadgeIndianRupee} label="Gross" value={formatINR(run.totals.gross)} tone="info" />
        <StatCard
          icon={Banknote}
          label="Net to pay"
          value={formatINR(run.totals.net)}
          tone="success"
          hint={`Deductions ${formatINR(run.totals.deductions)}`}
        />
        <StatCard
          icon={Wallet}
          label="PF to deposit"
          value={formatINR(run.totals.pfEmployee + run.totals.pfEmployer)}
          hint={`Employee ${formatINR(run.totals.pfEmployee)} + school ${formatINR(run.totals.pfEmployer)}`}
          tone="primary"
        />
      </div>

      <TableCard
        title="Payslips"
        actions={<StatusBadge tone={runTone(run.status)}>{runLabel(run.status)}</StatusBadge>}
        toolbar={<SearchInput value={q} onChange={setQ} placeholder="Search employee" />}
      >
        {!run.items.length ? (
          <TableEmpty icon={FileText} title="No payslips in this run" description="Recalculate to include employees." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead className="text-right">Paid days</TableHead>
                <TableHead className="text-right">Gross</TableHead>
                <TableHead className="text-right">PF</TableHead>
                <TableHead className="text-right">Other ded.</TableHead>
                <TableHead className="text-right">Net pay</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>
                    <PersonCell
                      name={`${i.employee.firstName} ${i.employee.lastName}`}
                      sub={[i.employee.employeeCode, i.employee.designation].filter(Boolean).join(" · ")}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {i.paidDays}
                    <span className="text-muted-foreground">/{i.daysInMonth}</span>
                    {i.lopDays ? <p className="text-xs text-destructive">LOP {i.lopDays}</p> : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatINR(i.gross)}
                    {i.bonus ? <p className="text-xs text-success-foreground">+{formatINR(i.bonus)} bonus</p> : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatINR(i.pfEmployee)}</TableCell>
                  <TableCell className="text-right tabular-nums">{i.otherDeductions ? formatINR(i.otherDeductions) : "—"}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatINR(i.net)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <div className="flex justify-end gap-1">
                      {canManage && draft ? (
                        <Button size="sm" variant="ghost" onClick={() => setEdit(i)}>
                          <Pencil data-icon="inline-start" />
                          Adjust
                        </Button>
                      ) : null}
                      <Button size="sm" variant="outline" onClick={() => void openSlip(i)}>
                        Payslip
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="pl-5 font-semibold">Total</TableCell>
                <TableCell />
                <TableCell className="text-right font-semibold tabular-nums">{formatINR(run.totals.gross)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatINR(run.totals.pfEmployee)}</TableCell>
                <TableCell />
                <TableCell className="text-right font-semibold tabular-nums">{formatINR(run.totals.net)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </TableCard>

      <ItemDialog item={edit} onClose={() => setEdit(null)} onSaved={load} />
      <Sheet open={!!slip} onOpenChange={(o) => !o && setSlip(null)}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-xl">
          <SheetHeader className="border-b border-border">
            <SheetTitle>Payslip · {monthLabel(run.periodKey)}</SheetTitle>
            <SheetDescription>{slip?.school?.name}</SheetDescription>
          </SheetHeader>
          <div className="p-5">{slip ? <PayslipView slip={slip} /> : null}</div>
        </SheetContent>
      </Sheet>
    </PageStack>
  );
}

export function PayrollPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const canManage = useAuth().hasPermission("school.payroll.manage");
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(thisMonth());
  const [generating, setGenerating] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [pfOpen, setPfOpen] = useState(false);
  const { pf, setPf } = usePfSettings(schoolId);

  const load = useCallback(() => {
    apiGet<Run[]>(`/ops/payroll?schoolId=${schoolId}`)
      .then(setRuns)
      .catch((e: Error) => setError(e.message));
  }, [schoolId]);
  useEffect(load, [load]);

  async function generate() {
    setGenerating(true);
    try {
      const r = await apiPost<{ id: number; employees: number; skipped: number }>("/ops/payroll/generate", {
        schoolId,
        periodKey: month,
      });
      toast.add({
        title: `Draft created for ${r.employees} employees`,
        description: r.skipped ? `${r.skipped} skipped (no salary structure)` : undefined,
        type: "success",
      });
      load();
      setSelected(r.id);
    } catch (err) {
      toast.add({ title: errMsg(err, "Could not generate"), type: "error" });
    } finally {
      setGenerating(false);
    }
  }

  if (selected) {
    return <RunDetailView runId={selected} canManage={canManage} onBack={() => setSelected(null)} onChanged={load} />;
  }

  const latest = runs?.[0];
  const paidThisYear = (runs ?? [])
    .filter((r) => r.status !== "DRAFT" && r.periodKey.startsWith(String(new Date().getFullYear())))
    .reduce((a, r) => a + r.totals.net, 0);

  return (
    <PageStack>
      <PageHeader
        title="Payroll"
        description="Monthly salary with provident fund, loss of pay and payslips"
        icon={Wallet}
        actions={
          <>
            <Button variant="outline" onClick={() => setPfOpen(true)} disabled={!canManage}>
              <Settings2 data-icon="inline-start" />
              PF settings
            </Button>
            {canManage ? (
              <div className="flex items-center gap-2">
                <Input
                  type="month"
                  aria-label="Month"
                  className="w-40"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
                <Button onClick={() => void generate()} disabled={generating || !month}>
                  {generating ? <Spinner data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
                  Generate
                </Button>
              </div>
            ) : null}
          </>
        }
      />

      {!runs && !error ? (
        <StatRowSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            icon={CalendarClock}
            label="Latest run"
            value={latest ? monthLabel(latest.periodKey) : "—"}
            hint={latest ? runLabel(latest.status) : "Generate your first payroll"}
          />
          <StatCard icon={Banknote} label="Latest net pay" value={formatINR(latest?.totals.net ?? 0)} tone="success" />
          <StatCard
            icon={Wallet}
            label="Latest PF to deposit"
            value={formatINR((latest?.totals.pfEmployee ?? 0) + (latest?.totals.pfEmployer ?? 0))}
            tone="info"
          />
          <StatCard icon={BadgeIndianRupee} label={`Paid in ${new Date().getFullYear()}`} value={formatINR(paidThisYear, true)} tone="primary" />
        </div>
      )}

      {pf ? (
        <p className="-mt-2 text-xs text-muted-foreground">
          {pf.pfEnabled
            ? `PF: ${pf.pfEmployeeRate}% employee + ${pf.pfEmployerRate}% school on basic + DA${pf.pfCapAtCeiling ? `, wage capped at ₹${pf.pfWageCeiling.toLocaleString("en-IN")}` : ""}. Approved unpaid leave is deducted as loss of pay.`
            : "PF deduction is switched off."}
        </p>
      ) : null}

      {error ? (
        <PageEmpty icon={Wallet} title="Could not load payroll" description={error} />
      ) : (
        <TableCard title="Payroll runs">
          {!runs ? (
            <TableSkeleton rows={4} cols={6} />
          ) : !runs.length ? (
            <TableEmpty
              icon={Wallet}
              title="No payroll yet"
              description="Set salary structures in HR, then pick a month and generate."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Employees</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">PF (both)</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((r) => (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => setSelected(r.id)}>
                    <TableCell className="font-medium">{monthLabel(r.periodKey)}</TableCell>
                    <TableCell>
                      <StatusBadge tone={runTone(r.status)}>{runLabel(r.status)}</StatusBadge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.totals.employees}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(r.totals.gross)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(r.totals.pfEmployee + r.totals.pfEmployer)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatINR(r.totals.net)}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost">
                        Open
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TableCard>
      )}

      <PfSettingsDialog open={pfOpen} onOpenChange={setPfOpen} schoolId={schoolId} pf={pf} onSaved={setPf} />
    </PageStack>
  );
}
