import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Banknote, CircleCheck, FolderTree, IndianRupee, Plus, Save, Trash2, UsersRound } from "lucide-react";
import { apiGet, apiPost, apiPut, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  CodeChip,
  FieldGrid,
  FormDialog,
  FormError,
  PageStack,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "./session-ctx";

export type { SessionCtx };
export { FeePaymentPage } from "./FeePaymentPage";
export { MyFeesPage } from "./MyFeesPage";

type FeeLineType = "TUITION" | "ANNUAL" | "EXAM" | "OTHER";
type FeeFrequency = "MONTHLY" | "QUARTERLY" | "ANNUAL";

type StructureListItem = {
  classId: number;
  className: string;
  classCode: string;
  structure: {
    id: number;
    name: string;
    lines: Array<{
      id: number;
      feeLineType: FeeLineType;
      label: string | null;
      amount: string;
      frequency: FeeFrequency;
      priority: number;
    }>;
  } | null;
};

type OtherRow = { label: string; amount: string; frequency: FeeFrequency };

const TIMES_PER_YEAR: Record<FeeFrequency, number> = { MONTHLY: 12, QUARTERLY: 4, ANNUAL: 1 };

function yearlyTotal(lines: Array<{ amount: string | number; frequency: FeeFrequency }>) {
  return lines.reduce((sum, l) => sum + (Number(l.amount) || 0) * TIMES_PER_YEAR[l.frequency], 0);
}

/** Class-level fee structure setup for the academic session. */
export function FeesPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const [items, setItems] = useState<StructureListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [classId, setClassId] = useState<string>("");
  const [saving, setSaving] = useState<"save" | "assign" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tuitionAmount, setTuitionAmount] = useState("");
  const [tuitionFreq, setTuitionFreq] = useState<FeeFrequency>("MONTHLY");
  const [annualAmount, setAnnualAmount] = useState("");
  const [examAmount, setExamAmount] = useState("");
  const [others, setOthers] = useState<OtherRow[]>([]);

  const load = useCallback(async () => {
    const data = await apiGet<StructureListItem[]>(`/fees/class-structures?schoolId=${schoolId}&academicYearId=${academicYearId}`);
    setItems(data);
    setClassId((current) => current || (data.length ? String(data[0].classId) : ""));
  }, [schoolId, academicYearId]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    if (!classId) return;
    const item = items.find((i) => String(i.classId) === classId);
    const lines = item?.structure?.lines ?? [];
    const tuition = lines.find((l) => l.feeLineType === "TUITION");
    const annual = lines.find((l) => l.feeLineType === "ANNUAL");
    const exam = lines.find((l) => l.feeLineType === "EXAM");
    setTuitionAmount(tuition ? String(Number(tuition.amount)) : "");
    setTuitionFreq(tuition?.frequency === "QUARTERLY" ? "QUARTERLY" : "MONTHLY");
    setAnnualAmount(annual ? String(Number(annual.amount)) : "");
    setExamAmount(exam ? String(Number(exam.amount)) : "");
    setOthers(
      lines
        .filter((l) => l.feeLineType === "OTHER")
        .map((l) => ({ label: l.label ?? "Other", amount: String(Number(l.amount)), frequency: l.frequency })),
    );
    setMessage(null);
    setError(null);
  }, [classId, items]);

  const draftTotal = useMemo(
    () =>
      yearlyTotal([
        { amount: tuitionAmount, frequency: tuitionFreq },
        { amount: annualAmount, frequency: "ANNUAL" },
        { amount: examAmount, frequency: "ANNUAL" },
        ...others,
      ]),
    [tuitionAmount, tuitionFreq, annualAmount, examAmount, others],
  );

  async function saveStructure() {
    setSaving("save");
    setError(null);
    setMessage(null);
    try {
      const lines: Array<{ feeLineType: FeeLineType; label?: string; amount: number; frequency: FeeFrequency }> = [];
      if (Number(tuitionAmount) > 0) lines.push({ feeLineType: "TUITION", amount: Number(tuitionAmount), frequency: tuitionFreq });
      if (Number(annualAmount) > 0) lines.push({ feeLineType: "ANNUAL", amount: Number(annualAmount), frequency: "ANNUAL" });
      if (Number(examAmount) > 0) lines.push({ feeLineType: "EXAM", amount: Number(examAmount), frequency: "ANNUAL" });
      for (const o of others) {
        if (!o.label.trim() || Number(o.amount) <= 0) continue;
        lines.push({ feeLineType: "OTHER", label: o.label.trim(), amount: Number(o.amount), frequency: o.frequency });
      }
      if (!lines.length) {
        setError("Add at least one fee amount.");
        return;
      }
      await apiPut("/fees/class-structures", { schoolId, academicYearId, classId: Number(classId), lines });
      setMessage("Fee plan saved. New admissions to this class get these dues automatically.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to save structure");
    } finally {
      setSaving(null);
    }
  }

  async function backfill() {
    setSaving("assign");
    setError(null);
    setMessage(null);
    try {
      const result = await apiPost<{ assigned: number; totalActive: number }>("/fees/assignments/backfill", {
        schoolId,
        academicYearId,
        classId: Number(classId),
      });
      setMessage(`Assigned fees to ${result.assigned} of ${result.totalActive} active students.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Backfill failed");
    } finally {
      setSaving(null);
    }
  }

  const selected = items.find((i) => String(i.classId) === classId);
  const configured = items.filter((i) => i.structure).length;

  return (
    <PageStack>
      <PageHeader
        icon={IndianRupee}
        title="Fee plans"
        description="Set each class's tuition, annual, exam and other fees for this year. New admissions pick up the plan automatically."
        crumbs={[{ label: t("nav.fees") }, { label: t("nav.feeStructure") }]}
        actions={
          <Button nativeButton={false} render={<Link to="../fees/payments" />}>
            <Banknote data-icon="inline-start" />
            Collect payments
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <Card className="gap-2 p-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 rounded-lg" />
            ))}
          </Card>
          <Card className="gap-5 p-5">
            <Skeleton className="h-6 w-48" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-20 rounded-lg" />
              ))}
            </div>
          </Card>
        </div>
      ) : !items.length ? (
        <TableCard>
          <TableEmpty
            icon={IndianRupee}
            title="No classes yet"
            description="Create classes first, then set a fee plan for each."
            action={
              <Button size="sm" nativeButton={false} render={<Link to="../classes" />}>
                Go to classes
              </Button>
            }
          />
        </TableCard>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          {/* Class list */}
          <Card className="gap-0 py-0 lg:sticky lg:top-4">
            <div className="border-b border-border px-4 py-3">
              <p className="text-sm font-semibold">Classes</p>
              <p className="text-xs text-muted-foreground">
                {configured} of {items.length} have a fee plan
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-chart-1" style={{ width: `${(configured / items.length) * 100}%` }} />
              </div>
            </div>
            <nav className="max-h-[60vh] overflow-y-auto p-2" aria-label="Classes">
              {items.map((c) => {
                const active = String(c.classId) === classId;
                const total = c.structure ? yearlyTotal(c.structure.lines) : null;
                return (
                  <button
                    key={c.classId}
                    type="button"
                    onClick={() => setClassId(String(c.classId))}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
                      active ? "bg-primary/10" : "hover:bg-muted",
                    )}
                  >
                    <span className={cn("size-2 shrink-0 rounded-full", c.structure ? "bg-success" : "bg-warning")} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm", active ? "font-semibold text-primary" : "font-medium")}>{c.className}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {total != null ? `${formatINR(total)} / year` : "Not set"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </Card>

          {/* Editor */}
          <Card className="gap-0 py-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate text-base font-semibold">{selected?.className}</h2>
                {selected ? <CodeChip>{selected.classCode}</CodeChip> : null}
                {selected?.structure ? (
                  <StatusBadge tone="success">Configured</StatusBadge>
                ) : (
                  <StatusBadge tone="warning">Not set</StatusBadge>
                )}
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Yearly total per student</p>
                <p className="text-xl font-semibold tabular-nums">{formatINR(draftTotal)}</p>
              </div>
            </div>

            <div className="space-y-6 p-5">
              {message ? (
                <Alert className="border-success/30 bg-success-soft">
                  <CircleCheck className="text-success-foreground" />
                  <AlertDescription className="text-success-foreground">{message}</AlertDescription>
                </Alert>
              ) : null}
              <FormError error={error} />

              <div className="grid gap-4 md:grid-cols-3">
                <FeeLineCard title="Tuition" hint="Charged every month or quarter" tone="primary">
                  <MoneyInput value={tuitionAmount} onChange={setTuitionAmount} placeholder="2,000" />
                  <NativeSelect
                    className="mt-2 w-full"
                    value={tuitionFreq}
                    onChange={(e) => setTuitionFreq(e.target.value as FeeFrequency)}
                    aria-label="Tuition frequency"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="QUARTERLY">Quarterly</option>
                  </NativeSelect>
                </FeeLineCard>
                <FeeLineCard title="Annual" hint="Once a year, paid first" tone="info">
                  <MoneyInput value={annualAmount} onChange={setAnnualAmount} placeholder="5,000" />
                </FeeLineCard>
                <FeeLineCard title="Exam" hint="Collected only via exam payment" tone="warning">
                  <MoneyInput value={examAmount} onChange={setExamAmount} placeholder="1,000" />
                </FeeLineCard>
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">Other fees</p>
                    <p className="text-xs text-muted-foreground">Lab, transport, sports and other extras.</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setOthers((prev) => [...prev, { label: "", amount: "", frequency: "ANNUAL" }])}
                  >
                    <Plus data-icon="inline-start" />
                    Add fee
                  </Button>
                </div>
                {others.length ? (
                  <div className="overflow-hidden rounded-xl border border-border">
                    {others.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid items-end gap-3 border-b border-border p-3 last:border-0 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                      >
                        <FormField label="Name">
                          <Input
                            value={row.label}
                            placeholder="Lab / Transport…"
                            onChange={(e) => setOthers(others.map((o, i) => (i === idx ? { ...o, label: e.target.value } : o)))}
                          />
                        </FormField>
                        <FormField label="Amount">
                          <MoneyInput
                            value={row.amount}
                            onChange={(amount) => setOthers(others.map((o, i) => (i === idx ? { ...o, amount } : o)))}
                          />
                        </FormField>
                        <FormField label="Frequency">
                          <NativeSelect
                            className="w-full"
                            value={row.frequency}
                            onChange={(e) =>
                              setOthers(others.map((o, i) => (i === idx ? { ...o, frequency: e.target.value as FeeFrequency } : o)))
                            }
                          >
                            <option value="ANNUAL">Annual</option>
                            <option value="MONTHLY">Monthly</option>
                            <option value="QUARTERLY">Quarterly</option>
                          </NativeSelect>
                        </FormField>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${row.label || "fee"}`}
                          onClick={() => setOthers(others.filter((_, i) => i !== idx))}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
                    No other fees added.
                  </p>
                )}
              </div>

              <p className="rounded-lg bg-muted/60 px-4 py-3 text-xs text-muted-foreground">
                Payments are applied in this order: Annual first, then each month's other fees and tuition, oldest month first. Exam fees
                are collected separately from the Payments page.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/40 px-5 py-4">
              {selected?.structure ? (
                <Button type="button" variant="outline" disabled={saving != null} onClick={() => void backfill()}>
                  {saving === "assign" ? <Spinner data-icon="inline-start" /> : <UsersRound data-icon="inline-start" />}
                  Assign to enrolled students
                </Button>
              ) : null}
              <Button type="button" disabled={saving != null} onClick={() => void saveStructure()}>
                {saving === "save" ? <Spinner data-icon="inline-start" /> : <Save data-icon="inline-start" />}
                {saving === "save" ? "Saving…" : "Save fee plan"}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </PageStack>
  );
}

function FeeLineCard({
  title,
  hint,
  tone,
  children,
}: {
  title: string;
  hint: string;
  tone: "primary" | "info" | "warning";
  children: ReactNode;
}) {
  const bar = { primary: "bg-primary", info: "bg-chart-1", warning: "bg-chart-4" }[tone];
  return (
    <div className="relative overflow-hidden rounded-xl border border-border p-4">
      <span className={cn("absolute inset-y-0 left-0 w-1", bar)} />
      <p className="text-sm font-semibold">{title}</p>
      <p className="mb-3 text-xs text-muted-foreground">{hint}</p>
      {children}
    </div>
  );
}

function MoneyInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
      <Input
        type="number"
        inputMode="decimal"
        min="0"
        step="0.01"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-7 tabular-nums"
      />
    </div>
  );
}

/** Legacy school-wide categories (still available by URL). */
export function FeeCategoriesPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const [categories, setCategories] = useState<
    Array<{
      id: number;
      categoryName: string;
      categoryCode: string;
      feeStructures: Array<{ id: number; structureName: string; amount: string }>;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<"category" | "structure" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catForm, setCatForm] = useState({ categoryName: "", categoryCode: "" });
  const [structForm, setStructForm] = useState({ feeCategoryId: "", structureName: "", structureCode: "", amount: "" });

  async function load() {
    setCategories(await apiGet(`/fees/categories?schoolId=${schoolId}`));
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  async function submit(e: FormEvent, run: () => Promise<unknown>) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await run();
      setDialog(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={FolderTree}
        title="Fee categories"
        description="Older school-wide categories. Use Fee plans for class billing."
        actions={
          <>
            <Button variant="outline" disabled={!categories.length} onClick={() => setDialog("structure")}>
              <Plus data-icon="inline-start" />
              Add structure
            </Button>
            <Button onClick={() => setDialog("category")}>
              <Plus data-icon="inline-start" />
              Add category
            </Button>
          </>
        }
      />

      <TableCard>
        {loading ? (
          <TableSkeleton rows={4} cols={3} />
        ) : !categories.length ? (
          <TableEmpty icon={FolderTree} title="No categories" description="Most schools only need Fee plans." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Structures</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.categoryName}</TableCell>
                  <TableCell>
                    <CodeChip>{c.categoryCode}</CodeChip>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {c.feeStructures.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {c.feeStructures.map((s) => (
                          <span key={s.id} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                            {s.structureName} · {formatINR(Number(s.amount))}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableCard>

      <FormDialog
        open={dialog === "category"}
        onOpenChange={(v) => {
          setDialog(v ? "category" : null);
          setError(null);
        }}
        title="Add category"
        onSubmit={(e) =>
          submit(e, async () => {
            await apiPost("/fees/categories", { schoolId, ...catForm });
            setCatForm({ categoryName: "", categoryCode: "" });
          })
        }
        submitLabel="Add category"
        saving={saving}
        error={error}
      >
        <FieldGrid>
          <FormField label="Name">
            <Input required value={catForm.categoryName} onChange={(e) => setCatForm({ ...catForm, categoryName: e.target.value })} />
          </FormField>
          <FormField label="Code">
            <Input required value={catForm.categoryCode} onChange={(e) => setCatForm({ ...catForm, categoryCode: e.target.value })} />
          </FormField>
        </FieldGrid>
      </FormDialog>

      <FormDialog
        open={dialog === "structure"}
        onOpenChange={(v) => {
          setDialog(v ? "structure" : null);
          setError(null);
        }}
        title="Add structure"
        onSubmit={(e) =>
          submit(e, () =>
            apiPost("/fees/structures", {
              schoolId,
              feeCategoryId: Number(structForm.feeCategoryId),
              structureName: structForm.structureName,
              structureCode: structForm.structureCode,
              amount: Number(structForm.amount),
            }),
          )
        }
        submitLabel="Add structure"
        saving={saving}
        error={error}
      >
        <FormField label="Category">
          <NativeSelect
            className="w-full"
            required
            value={structForm.feeCategoryId}
            onChange={(e) => setStructForm({ ...structForm, feeCategoryId: e.target.value })}
          >
            <option value="">Select category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.categoryName}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FieldGrid>
          <FormField label="Name">
            <Input required value={structForm.structureName} onChange={(e) => setStructForm({ ...structForm, structureName: e.target.value })} />
          </FormField>
          <FormField label="Code">
            <Input required value={structForm.structureCode} onChange={(e) => setStructForm({ ...structForm, structureCode: e.target.value })} />
          </FormField>
          <FormField label="Amount">
            <MoneyInput value={structForm.amount} onChange={(amount) => setStructForm({ ...structForm, amount })} />
          </FormField>
        </FieldGrid>
      </FormDialog>
    </PageStack>
  );
}

