import { useState, type FormEvent } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { FieldGrid, FormDialog, PageStack, SearchInput } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { classAndSection } from "@/lib/class-name";
import { formatDate, formatINR } from "@/lib/format";
import { today } from "@/lib/school-calendar";
import { useApi } from "@/lib/use-api";
import type { SessionCtx } from "./session-ctx";
import { sessionEnrollment, type StudentRow } from "./students-types";

type LateFee = { enabled: boolean; kind: "ONCE" | "PER_DAY"; amount: number; graceDays: number; maxAmount: number | null; startsOn: string };
type Discount = {
  id: number; name: string; kind: string; valueType: "PERCENT" | "FIXED"; value: number; feeTypes: string[];
  students: Array<{ id: number; studentId: number; enrollmentId: number; name: string; className: string; saved: number }>;
};
type Pick = { enrollmentId: number; name: string; className: string; note?: string };
const FEES: Record<string, string> = { TUITION: "Tuition", ANNUAL: "Annual", EXAM: "Exam", OTHER: "Other" };
const problemText = (e: unknown) => (e instanceof Error ? e.message : "That did not work. Try again.");
const kids = (n: number) => `${n} ${n === 1 ? "student" : "students"}`;
type Worth = { valueType: "PERCENT" | "FIXED"; value: number };
const worth = (d: Worth) => (d.valueType === "PERCENT" ? `${d.value}% off` : `${formatINR(d.value)} off each payment of`);

const lateFeeText = (r: LateFee) =>
  r.kind === "ONCE"
    ? `${formatINR(r.amount)} is added once when a fee is more than ${r.graceDays} days late.`
    : `${formatINR(r.amount)} is added for each day after ${r.graceDays} days, up to ${formatINR(r.maxAmount ?? 0)}.`;

/** The school's own money rules: what late payers are charged and who pays less. */
export function FeeRulesPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const canEdit = useAuth().hasPermission("school.fees.manage");
  const late = useApi<LateFee | null>(`/fees/late-fee?schoolId=${schoolId}`);
  const discounts = useApi<Discount[]>(`/fees/discounts?schoolId=${schoolId}&academicYearId=${academicYearId}`);
  if (late.error || discounts.error) return <LoadError what="fee rules" onRetry={() => { late.retry(); discounts.retry(); }} />;
  if (late.data === undefined || !discounts.data) return <PageStack><LoadingBlock className="h-16" /><LoadingBlock className="h-40" /><LoadingBlock className="h-72" /></PageStack>;
  const given = new Set(discounts.data.flatMap((d) => d.students.map((s) => s.enrollmentId))).size;
  return (
    <PageStack>
      <PageTitle title="Late fees and discounts" summary={`Late fees are ${late.data?.enabled ? "on" : "off"}. ${given ? `${kids(given)} ${given === 1 ? "has" : "have"} a discount.` : "Nobody has a discount."}`} />
      <LateFeeCard schoolId={schoolId} rule={late.data} canEdit={canEdit} onSaved={late.retry} />
      <Discounts schoolId={schoolId} academicYearId={academicYearId} rows={discounts.data} canEdit={canEdit} onChanged={discounts.retry} />
    </PageStack>
  );
}

function LateFeeCard({ schoolId, rule, canEdit, onSaved }: { schoolId: number; rule: LateFee | null; canEdit: boolean; onSaved: () => void }) {
  const [form, setForm] = useState<LateFee | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const start = () => { setProblem(null); setForm(rule ?? { enabled: true, kind: "PER_DAY", amount: 10, graceDays: 10, maxAmount: 500, startsOn: today() }); };

  async function send(next: LateFee) {
    setSaving(true);
    setProblem(null);
    try {
      const { charged } = await apiPut<{ charged: number }>("/fees/late-fee", { schoolId, ...next });
      toast.add({ title: next.enabled ? "Late fees are on" : "Late fees are off", description: charged ? `${charged} late payments were charged now.` : undefined, type: "success" });
      setForm(null);
      onSaved();
    } catch (e) {
      if (form) setProblem(problemText(e));
      else toast.add({ title: problemText(e), type: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title="Late fee" note={rule ? `${lateFeeText(rule)} It counts for fees due from ${formatDate(rule.startsOn)}.` : "Nothing is charged when a family pays late."}>
      <div className="flex flex-wrap items-center gap-3 border-t px-5 py-4">
        <StatusPill tone={rule?.enabled ? "success" : "neutral"}>{rule?.enabled ? "On" : "Off"}</StatusPill>
        {canEdit ? <PortalButton onClick={start}>{rule?.enabled ? "Change late fee" : "Turn on late fees"}</PortalButton> : null}
        {canEdit && rule?.enabled ? <PortalButton disabled={saving} onClick={() => void send({ ...rule, enabled: false })}>Turn off</PortalButton> : null}
      </div>
      {form ? (
        <FormDialog open onOpenChange={(v) => !v && setForm(null)} title="Late fee" description="It is added by itself a few times a day. You can remove it for one student on their page." onSubmit={(e: FormEvent) => { e.preventDefault(); void send({ ...form, enabled: true }); }} submitLabel={saving ? "Saving…" : "Save late fee"} saving={saving} error={problem}>
          <FormField label="How is it charged?">
            <NativeSelect className="w-full" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as LateFee["kind"] })}>
              <option value="PER_DAY">For every day it is late</option>
              <option value="ONCE">Once for each late fee</option>
            </NativeSelect>
          </FormField>
          <FieldGrid>
            <FormField label={form.kind === "PER_DAY" ? "Amount for each day (₹)" : "Amount (₹)"}><Input required type="number" min={1} step="0.01" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></FormField>
            {form.kind === "PER_DAY" ? <FormField label="Never more than (₹)"><Input required type="number" min={1} step="0.01" value={form.maxAmount ?? ""} onChange={(e) => setForm({ ...form, maxAmount: Number(e.target.value) || null })} /></FormField> : null}
            <FormField label="Free days after the due date"><Input required type="number" min={0} max={90} value={form.graceDays} onChange={(e) => setForm({ ...form, graceDays: Number(e.target.value) })} /></FormField>
            <FormField label="For fees due from"><DatePicker required value={form.startsOn} onChange={(v) => setForm({ ...form, startsOn: v })} /></FormField>
          </FieldGrid>
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">{lateFeeText(form)}{form.startsOn < today() ? " Fees that are already late are charged as soon as you save." : ""}</p>
        </FormDialog>
      ) : null}
    </SectionCard>
  );
}

const NEW = { name: "", kind: "OTHER", valueType: "PERCENT" as "PERCENT" | "FIXED", value: "", feeTypes: ["TUITION"] };

function Discounts({ schoolId, academicYearId, rows, canEdit, onChanged }: { schoolId: number; academicYearId: number; rows: Discount[]; canEdit: boolean; onChanged: () => void }) {
  const [form, setForm] = useState<typeof NEW | null>(null);
  const [giving, setGiving] = useState<Discount | null>(null);
  const [options, setOptions] = useState<Pick[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState("");
  const [stopping, setStopping] = useState<{ id: number; name: string; rule: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(work: () => Promise<string>, close: () => void) {
    setSaving(true);
    setProblem(null);
    try {
      toast.add({ title: await work(), type: "success" });
      close();
      onChanged();
    } catch (e) {
      setProblem(problemText(e));
      if (!form && !giving) toast.add({ title: problemText(e), type: "error" });
    } finally {
      setSaving(false);
    }
  }
  async function openGive(d: Discount) {
    setGiving(d);
    setOptions(null);
    setPicked(new Set());
    setQuery("");
    setProblem(null);
    const at = `schoolId=${schoolId}&academicYearId=${academicYearId}`;
    const has = new Set(d.students.map((s) => s.enrollmentId));
    try {
      if (d.kind === "SIBLING") {
        const list = await apiGet<Array<Pick & { olderSibling: string }>>(`/fees/discounts/siblings?${at}`);
        const open = list.filter((s) => !has.has(s.enrollmentId)).map((s) => ({ ...s, note: `Older child: ${s.olderSibling}` }));
        setOptions(open);
        setPicked(new Set(open.map((s) => s.enrollmentId)));
      } else {
        const list = await apiGet<StudentRow[]>(`/students?${at}`);
        setOptions(list.flatMap((s) => {
          const e = sessionEnrollment(s, academicYearId);
          return e && e.status === "ACTIVE" && !has.has(e.id) ? [{ enrollmentId: e.id, name: `${s.firstName} ${s.lastName}`, className: classAndSection(e.class?.className ?? "", e.section?.sectionName) }] : [];
        }));
      }
    } catch (e) {
      setOptions([]);
      setProblem(problemText(e));
    }
  }
  const shown = (options ?? []).filter((s) => `${s.name} ${s.className}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Discounts</h2>
        {canEdit && rows.length ? <PortalButton main onClick={() => { setProblem(null); setForm(NEW); }}>Add a discount</PortalButton> : null}
      </div>
      {!rows.length ? (
        <PageMessage title="No discounts yet" text="Add one for brothers and sisters, a scholarship or staff children. It is taken off their fees by itself." action={canEdit ? <PortalButton main onClick={() => { setProblem(null); setForm({ ...NEW, name: "Brother or sister", kind: "SIBLING" }); }}>Add a discount</PortalButton> : undefined} />
      ) : rows.map((d) => (
        <SectionCard key={d.id} title={d.name} note={`${worth(d)} ${d.feeTypes.map((f) => FEES[f]!.toLowerCase()).join(", ")} fees. ${d.students.length ? `${kids(d.students.length)} saved ${formatINR(d.students.reduce((n, s) => n + s.saved, 0))} this year.` : "Nobody has it yet."}`}>
          {d.students.length ? (
            <ul className="max-h-96 divide-y overflow-y-auto border-t">
              {d.students.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-40"><Link className="font-medium underline-offset-4 hover:underline" to={`../students/${s.studentId}`}>{s.name}</Link><p className="text-[13px] text-muted-foreground">{s.className}</p></div>
                  <span className="tabular-nums">{formatINR(s.saved)} off</span>
                  {canEdit ? <PortalButton aria-label={`Stop ${d.name} for ${s.name}`} onClick={() => setStopping({ id: s.id, name: s.name, rule: d.name })}>Stop</PortalButton> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {canEdit ? (
            <div className="flex flex-wrap gap-3 border-t px-5 py-4">
              <PortalButton onClick={() => void openGive(d)}>{d.kind === "SIBLING" ? "Find brothers and sisters" : "Give to students"}</PortalButton>
              {!d.students.length ? <PortalButton disabled={saving} onClick={() => void run(async () => { await apiDelete(`/fees/discounts/${d.id}`); return "Discount deleted"; }, () => undefined)}>Delete</PortalButton> : null}
            </div>
          ) : null}
        </SectionCard>
      ))}

      {form ? (
        <FormDialog open onOpenChange={(v) => !v && setForm(null)} title="Add a discount" description="Next, choose the students who get it." onSubmit={(e) => { e.preventDefault(); void run(async () => { await apiPost("/fees/discounts", { schoolId, ...form, value: Number(form.value) }); return "Discount added"; }, () => setForm(null)); }} submitLabel={saving ? "Adding…" : "Add discount"} saving={saving} error={problem}>
          <FormField label="Who is it for?">
            <NativeSelect className="w-full" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="SIBLING">Younger brothers and sisters</option>
              <option value="SCHOLARSHIP">Scholarship</option>
              <option value="OTHER">Someone else</option>
            </NativeSelect>
          </FormField>
          <FormField label="Name"><Input required maxLength={80} placeholder="Staff children" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></FormField>
          <FieldGrid>
            <FormField label="Kind of discount">
              <NativeSelect className="w-full" value={form.valueType} onChange={(e) => setForm({ ...form, valueType: e.target.value as "PERCENT" | "FIXED" })}>
                <option value="PERCENT">Part of the fee (%)</option>
                <option value="FIXED">Fixed amount (₹)</option>
              </NativeSelect>
            </FormField>
            <FormField label={form.valueType === "PERCENT" ? "Percent off" : "Off each payment (₹)"}><Input required type="number" min={0.01} max={form.valueType === "PERCENT" ? 100 : undefined} step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></FormField>
          </FieldGrid>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Which fees?</legend>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(FEES).map(([k, v]) => (
                <label key={k} className="flex min-h-11 items-center gap-2.5 rounded-lg border px-3 text-sm">
                  <Checkbox checked={form.feeTypes.includes(k)} onCheckedChange={(on) => setForm({ ...form, feeTypes: on ? [...form.feeTypes, k] : form.feeTypes.filter((x) => x !== k) })} />{v}
                </label>
              ))}
            </div>
          </fieldset>
        </FormDialog>
      ) : null}

      {giving ? (
        <FormDialog open onOpenChange={(v) => !v && setGiving(null)} title={`Give ${giving.name}`} description="It comes off every unpaid fee it covers, and off new ones." onSubmit={(e) => { e.preventDefault(); if (!picked.size) return setProblem("Choose a student"); void run(async () => { const r = await apiPost<{ given: number; saved: number }>(`/fees/discounts/${giving.id}/students`, { enrollmentIds: [...picked] }); return `${kids(r.given)} pay ${formatINR(r.saved)} less`; }, () => setGiving(null)); }} submitLabel={saving ? "Saving…" : picked.size ? `Give to ${kids(picked.size)}` : "Give discount"} saving={saving} error={problem}>
          <SearchInput value={query} onChange={setQuery} placeholder="Search a name or class" />
          {!options ? <LoadingBlock className="h-40" /> : !options.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{giving.kind === "SIBLING" ? "No more brothers or sisters found. They are found when children share the same parent login." : "Every student already has it."}</p>
          ) : (
            <ul className="grid gap-2">
              {shown.slice(0, 60).map((s) => (
                <li key={s.enrollmentId}>
                  <label className="flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm">
                    <Checkbox checked={picked.has(s.enrollmentId)} onCheckedChange={(on) => { const next = new Set(picked); if (on) next.add(s.enrollmentId); else next.delete(s.enrollmentId); setPicked(next); }} />
                    <span>{s.name}<span className="block text-xs text-muted-foreground">{s.className}{s.note ? `. ${s.note}` : ""}</span></span>
                  </label>
                </li>
              ))}
              {shown.length > 60 ? <li className="text-center text-[13px] text-muted-foreground">{shown.length - 60} more. Search to find them.</li> : null}
            </ul>
          )}
        </FormDialog>
      ) : null}
      <AlertDialog open={Boolean(stopping)} onOpenChange={(v) => !v && setStopping(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop {stopping?.rule} for {stopping?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Fees due from today go back to the full amount. Older fees keep the discount.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <PortalButton onClick={() => setStopping(null)}>Keep it</PortalButton>
            <PortalButton main disabled={saving} onClick={() => void run(async () => { const r = await apiDelete<{ addedBack: number }>(`/fees/student-discounts/${stopping!.id}`); return `Discount stopped. ${formatINR(r.addedBack)} was added back.`; }, () => setStopping(null))}>Stop discount</PortalButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
