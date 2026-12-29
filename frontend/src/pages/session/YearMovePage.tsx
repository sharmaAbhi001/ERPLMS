import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { FieldGrid, PageStack } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, LoadingBlock, NumberCard, NumberCards, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { classAndSection } from "@/lib/class-name";
import { formatDate, formatINR } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import type { SessionCtx } from "./session-ctx";

type Row = {
  classId: number; className: string; sectionId: number; sectionName: string; leaves: boolean; toClassId: number | null; toSectionId: number | null;
  students: Array<{ enrollmentId: number; name: string; rollNumber: string; placed: boolean }>;
};
type Preview = {
  from: { id: number; name: string; startDate: string; endDate: string };
  to: { id: number | null; name: string; startDate: string; endDate: string; started: boolean };
  rows: Row[];
  classes: Array<{ id: number; className: string; sections: Array<{ id: number; sectionName: string }> }>;
  students: number; placed: number; canUndo: boolean; unpaid: number; feePlansNow: number; feePlansNext: number;
};
type Choice = { leaves: boolean; toClassId: number | null; toSectionId: number | null };
const kids = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "student" : "students"}`;

/** Moves the whole school to its next year: check the filled-in classes, prepare, then start. */
export function YearMovePage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const { data, error, retry } = useApi<Preview>(`/year-move?schoolId=${schoolId}`);
  if (error) return <LoadError what="next year" onRetry={retry} />;
  if (!data) return <PageStack><LoadingBlock className="h-16" /><LoadingBlock className="h-32" /><LoadingBlock className="h-96" /></PageStack>;
  // A new key drops old choices when another year or a finished move comes back.
  return <Mover key={`${data.from.id}-${data.placed}`} schoolId={schoolId} data={data} retry={retry} />;
}

function Mover({ schoolId, data, retry }: { schoolId: number; data: Preview; retry: () => void }) {
  const navigate = useNavigate();
  const { hasPermission, setSessionContext } = useAuth();
  const canFees = hasPermission("school.fees.manage");
  const [choices, setChoices] = useState<Record<number, Choice>>(() => Object.fromEntries(data.rows.map((r) => [r.sectionId, { leaves: r.leaves, toClassId: r.toClassId, toSectionId: r.toSectionId }])));
  const [stay, setStay] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<number | null>(null);
  const [year, setYear] = useState({ name: data.to.name, startDate: data.to.startDate, endDate: data.to.endDate });
  const [copyFees, setCopyFees] = useState(canFees && data.feePlansNow > 0);
  const [increase, setIncrease] = useState("0");
  const [copyTeachers, setCopyTeachers] = useState(true);
  const [newRolls, setNewRolls] = useState(false);
  const [asking, setAsking] = useState<"prepare" | "undo" | "start" | null>(null);
  const [busy, setBusy] = useState(false);

  const left = data.students - data.placed;
  const unclear = data.rows.filter((r) => !choices[r.sectionId]!.leaves && !choices[r.sectionId]!.toSectionId && r.students.some((s) => !s.placed));
  const count = { move: 0, stay: 0, leave: 0 };
  for (const r of data.rows) for (const s of r.students) {
    if (s.placed) continue;
    if (stay.has(s.enrollmentId)) count.stay += 1;
    else if (choices[r.sectionId]!.leaves) count.leave += 1;
    else count.move += 1;
  }
  const todo = count.move + count.stay;
  const set = (id: number, c: Partial<Choice>) => setChoices({ ...choices, [id]: { ...choices[id]!, ...c } });
  const chooseClass = (r: Row, value: string) => {
    if (value === "leaves") return set(r.sectionId, { leaves: true, toClassId: null, toSectionId: null });
    const sections = data.classes.find((c) => String(c.id) === value)?.sections ?? [];
    const letter = (n: string) => n.match(/[A-Za-z]+$/)?.[0]?.toUpperCase();
    const same = sections.find((s) => letter(s.sectionName) === letter(r.sectionName));
    set(r.sectionId, { leaves: false, toClassId: Number(value) || null, toSectionId: (same ?? (sections.length === 1 ? sections[0] : undefined))?.id ?? null });
  };

  async function run(work: () => Promise<string>) {
    setBusy(true);
    try {
      toast.add({ title: await work(), type: "success" });
      setAsking(null);
      retry();
    } catch (e) {
      toast.add({ title: e instanceof Error ? e.message : "That did not work. Try again.", type: "error" });
    } finally {
      setBusy(false);
    }
  }
  const prepare = () => run(async () => {
    const res = await apiPost<{ yearName: string; moved: number; repeating: number }>("/year-move/prepare", {
      schoolId, fromYearId: data.from.id, toYear: data.to.id ? { id: data.to.id } : year,
      moves: data.rows.filter((r) => !unclear.includes(r)).map((r) => ({ sectionId: r.sectionId, ...choices[r.sectionId]! })),
      stayBack: [...stay], copyFees, feeIncreasePercent: copyFees ? Number(increase) || 0 : 0, copyTeachers, newRollNumbers: newRolls,
    });
    return `${kids(res.moved + res.repeating)} now have a class in ${res.yearName}`;
  });
  const undo = () => run(async () => `${kids((await apiPost<{ removed: number }>("/year-move/undo", { schoolId, yearId: data.to.id })).removed)} taken out of ${data.to.name}`);
  async function start() {
    setBusy(true);
    try {
      const leavingClassIds = data.rows.filter((r) => choices[r.sectionId]!.leaves).map((r) => r.classId);
      const res = await apiPost<{ yearName: string; students: number; withoutPlace: number }>("/year-move/start", { schoolId, yearId: data.to.id, leavingClassIds });
      toast.add({ title: `${res.yearName} has started with ${kids(res.students)}`, description: res.withoutPlace ? `${kids(res.withoutPlace)} from last year have no class yet.` : undefined, type: "success" });
      await setSessionContext(data.to.id!, schoolId);
      navigate(`/s/${schoolId}/a/${data.to.id}/dashboard`);
    } catch (e) {
      toast.add({ title: e instanceof Error ? e.message : "The year could not be started. Try again.", type: "error" });
      setBusy(false);
    }
  }

  const ready = data.placed > 0 && !data.to.started;
  const summary = !data.students
    ? `${data.from.name} has no students to move`
    : ready
      ? `${kids(data.placed)} already have a class in ${data.to.name}. ${data.from.name} carries on until you start the new year.`
      : `From ${data.from.name} to ${data.to.name}. Nothing changes for families until you start the new year.`;
  if (!data.students) return <PageStack><PageTitle title="Move to next year" summary={summary} /><PageMessage title="No students to move" text="Add students to this year first. Then come back here when the year ends." /></PageStack>;

  return (
    <PageStack>
      <PageTitle title="Move to next year" summary={summary} action={ready ? <PortalButton main disabled={busy} onClick={() => setAsking("start")}>Start {data.to.name}</PortalButton> : undefined} />
      <NumberCards>
        <NumberCard lead label="Move up" value={count.move.toLocaleString("en-IN")} note={data.placed ? `${kids(data.placed)} already placed` : "To the class shown below"} />
        <NumberCard label="Stay in the same class" value={String(count.stay)} note="Open a class below to choose them" />
        <NumberCard label="Finish school" value={String(count.leave)} note="They leave when the new year starts" />
        <NumberCard label="Fees still unpaid" value={formatINR(data.unpaid)} note={`From ${data.from.name}. You can still collect them later.`} />
      </NumberCards>

      {unclear.length ? (
        <div role="status" className="rounded-[12px] border bg-warning-soft px-5 py-4 text-sm text-warning-foreground">
          Choose next year's class for {unclear.map((r) => classAndSection(r.className, r.sectionName)).join(", ")}. The other classes are filled in.
        </div>
      ) : null}

      <SectionCard title="Where each class goes" note="Filled in for you. Change any that are wrong.">
        <ul className="divide-y border-t">
          {data.rows.map((r) => {
            const c = choices[r.sectionId]!;
            const waiting = r.students.filter((s) => !s.placed);
            const sections = data.classes.find((x) => x.id === c.toClassId)?.sections ?? [];
            const staying = waiting.filter((s) => stay.has(s.enrollmentId)).length;
            const name = classAndSection(r.className, r.sectionName);
            return (
              <li key={r.sectionId} className="px-5 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-medium">{name}</p>
                    <p className="text-[13px] text-muted-foreground">{kids(r.students.length)}{staying ? `, ${staying} staying` : ""}</p>
                  </div>
                  {waiting.length ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        {c.leaves ? null : <span className="text-sm text-muted-foreground">goes to</span>}
                        <NativeSelect aria-label={`Next class of ${name}`} value={c.leaves ? "leaves" : (c.toClassId ?? "")} onChange={(e) => chooseClass(r, e.target.value)}>
                          <option value="">Choose a class</option>
                          {data.classes.filter((x) => x.sections.length).map((x) => <option key={x.id} value={x.id}>{x.className}</option>)}
                          <option value="leaves">Finishes school</option>
                        </NativeSelect>
                        {!c.leaves ? (
                          <NativeSelect aria-label={`Next section of ${name}`} disabled={!c.toClassId} value={c.toSectionId ?? ""} onChange={(e) => set(r.sectionId, { toSectionId: Number(e.target.value) || null })}>
                            <option value="">Section</option>
                            {sections.map((s) => <option key={s.id} value={s.id}>{s.sectionName}</option>)}
                          </NativeSelect>
                        ) : null}
                      </div>
                      <PortalButton aria-expanded={open === r.sectionId} aria-label={`Who stays back in ${name}`} onClick={() => setOpen(open === r.sectionId ? null : r.sectionId)}>{open === r.sectionId ? "Close" : "Who stays back?"}</PortalButton>
                    </>
                  ) : <StatusPill tone="success">Done</StatusPill>}
                </div>
                {open === r.sectionId ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {waiting.map((s) => (
                      <label key={s.enrollmentId} className="flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm">
                        <Checkbox checked={stay.has(s.enrollmentId)} onCheckedChange={(on) => { const next = new Set(stay); if (on) next.add(s.enrollmentId); else next.delete(s.enrollmentId); setStay(next); }} />
                        <span className="min-w-0 truncate">{s.name}<span className="block text-xs text-muted-foreground">Roll {s.rollNumber}</span></span>
                      </label>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </SectionCard>

      {left > count.leave ? (
        <SectionCard title={`Set up ${data.to.name}`} note={data.to.id ? `${formatDate(data.to.startDate)} to ${formatDate(data.to.endDate)}` : "This year is added for you. Check its name and dates."}>
          <div className="grid gap-4 border-t px-5 py-5">
            {!data.to.id ? (
              <>
                <FormField label="Year"><Input value={year.name} maxLength={40} onChange={(e) => setYear({ ...year, name: e.target.value })} /></FormField>
                <FieldGrid>
                  <FormField label="First day"><DatePicker value={year.startDate} onChange={(v) => setYear({ ...year, startDate: v })} /></FormField>
                  <FormField label="Last day"><DatePicker value={year.endDate} onChange={(v) => setYear({ ...year, endDate: v })} /></FormField>
                </FieldGrid>
              </>
            ) : null}
            {canFees && data.feePlansNow ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex min-h-11 items-center gap-2.5 text-sm"><Checkbox checked={copyFees} onCheckedChange={(v) => setCopyFees(Boolean(v))} />Copy this year's fee plans{data.feePlansNext ? ` (${data.feePlansNext} already set are kept)` : ""}</label>
                {copyFees ? <label className="flex items-center gap-2 text-sm">and raise fees by<Input className="w-20" type="number" min={0} max={100} step={0.5} value={increase} onChange={(e) => setIncrease(e.target.value)} />%</label> : null}
              </div>
            ) : null}
            <label className="flex min-h-11 items-center gap-2.5 text-sm"><Checkbox checked={copyTeachers} onCheckedChange={(v) => setCopyTeachers(Boolean(v))} />Keep the same teachers for each class and subject</label>
            <label className="flex min-h-11 items-center gap-2.5 text-sm"><Checkbox checked={newRolls} onCheckedChange={(v) => setNewRolls(Boolean(v))} />Give new roll numbers, in order of name</label>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t px-5 py-4">
            <PortalButton main={!ready} disabled={busy || !todo || unclear.length === data.rows.length} onClick={() => setAsking("prepare")}>Prepare {data.to.id ? data.to.name : year.name}</PortalButton>
            <p className="text-[13px] text-muted-foreground">You can undo this until the new year starts.</p>
          </div>
        </SectionCard>
      ) : null}
      {data.canUndo ? <div className="flex flex-wrap items-center gap-3"><PortalButton disabled={busy} onClick={() => setAsking("undo")}>Undo the preparation</PortalButton><p className="text-[13px] text-muted-foreground">Use this if you want to change where a class goes.</p></div> : null}

      <AlertDialog open={asking !== null} onOpenChange={(v) => !v && !busy && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === "prepare" ? `Give ${kids(todo - unclear.reduce((n, r) => n + r.students.filter((s) => !s.placed).length, 0))} a class in ${data.to.id ? data.to.name : year.name}?` : asking === "undo" ? `Take everyone out of ${data.to.name}?` : `Start ${data.to.name} now?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "prepare"
                ? `${count.stay ? `${kids(count.stay)} ${count.stay === 1 ? "stays" : "stay"} in the same class. ` : ""}${data.from.name} stays the current year, so attendance and fees go on as before.`
                : asking === "undo"
                  ? "Their prepared classes and fees for next year are deleted. This year is not touched, and you can prepare again."
                  : `Everyone will see ${data.to.name} from now on. ${data.from.name} is closed, and students in the last class are marked as finished. Unpaid fees stay open. This cannot be undone here.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <PortalButton disabled={busy} onClick={() => setAsking(null)}>Not now</PortalButton>
            <PortalButton main disabled={busy} onClick={() => void (asking === "prepare" ? prepare() : asking === "undo" ? undo() : start())}>{busy ? "Working…" : asking === "prepare" ? "Prepare" : asking === "undo" ? "Undo" : "Start the year"}</PortalButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageStack>
  );
}
