import { useSay } from "@/lib/words";
import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FieldGrid, FormDialog, PageStack } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill, type PillTone } from "@/components/portal/portal-kit";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { apiDelete, apiPatch, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { addMonths, EVENT_LABEL, howSoon, monthTitle, monthWeeks, onDay, today, whenText, type CalendarItem, type EventType } from "@/lib/school-calendar";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "@/pages/session/session-ctx";

const TONE: Record<EventType, PillTone> = { HOLIDAY: "success", EXAM: "warning", MEETING: "neutral", EVENT: "neutral" };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
type Form = { id: string | null; title: string; type: EventType; startDate: string; endDate: string; note: string };

/** What is coming up in school, for everyone. Managers can also change it. */
export function SchoolCalendarPage() {
  const w = useSay();
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const canEdit = useAuth().hasPermission("school.academics.manage");
  const { data, error, retry } = useApi<CalendarItem[]>(`/calendar?schoolId=${schoolId}&academicYearId=${academicYearId}`);
  const now = today();
  const [month, setMonth] = useState(now.slice(0, 7));
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CalendarItem | null>(null);

  if (error) return <LoadError what={w("the calendar")} onRetry={retry} />;
  if (!data) return <PageStack><LoadingBlock className="h-16" /><LoadingBlock className="h-96" /></PageStack>;

  const add = (day = now) => { setProblem(null); setForm({ id: null, title: "", type: "HOLIDAY", startDate: day, endDate: day, note: "" }); };
  const edit = (e: CalendarItem) => { setProblem(null); setForm({ ...e, note: e.note ?? "" }); };
  const coming = data.filter((e) => e.endDate >= now);
  const inMonth = data.filter((e) => e.startDate.slice(0, 7) <= month && e.endDate.slice(0, 7) >= month);
  const next = coming[0];

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const { id, ...body } = form;
    setSaving(true);
    setProblem(null);
    try {
      if (id) await apiPatch(`/calendar/${id}`, body);
      else await apiPost("/calendar", { schoolId, academicYearId, ...body });
      toast.add({ title: id ? "Calendar updated" : "Added to the calendar", type: "success" });
      setMonth(body.startDate.slice(0, 7));
      setForm(null);
      retry();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!removing) return;
    try {
      await apiDelete(`/calendar/${removing.id}`);
      toast.add({ title: "Removed from the calendar", type: "success" });
      setRemoving(null);
      retry();
    } catch (err) {
      toast.add({ title: err instanceof Error ? err.message : "Could not remove it. Try again.", type: "error" });
    }
  }

  return (
    <PageStack>
      <PageTitle
        title={w("School calendar")}
        summary={next ? w("Next: {{title}}, {{when}}", { title: next.title, when: howSoon(next, now).toLowerCase() }) : w("Nothing is coming up this year")}
        action={canEdit ? <PortalButton main onClick={() => add()}>Add a date</PortalButton> : undefined}
      />
      {!data.length ? (
        <PageMessage
          title={w("The calendar is empty")}
          text={canEdit ? "Add holidays, meetings and events. Everyone in the school, parents too, will see them here." : w("Holidays, exams and events will show here when the school adds them.")}
          action={canEdit ? <PortalButton onClick={() => add()}>Add the first date</PortalButton> : undefined}
        />
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <SectionCard title={monthTitle(month)} note={inMonth.length ? w(inMonth.length === 1 ? "{{n}} date this month" : "{{n}} dates this month", { n: inMonth.length }) : w("Nothing this month")} className="xl:order-none order-last">
            <div className="flex gap-2 px-5 pb-4">
              <PortalButton aria-label={w("Month before")} className="w-11 px-0" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></PortalButton>
              <PortalButton aria-label={w("Next month")} className="w-11 px-0" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></PortalButton>
              {month !== now.slice(0, 7) ? <PortalButton onClick={() => setMonth(now.slice(0, 7))}>{w("This month")}</PortalButton> : null}
            </div>
            <table className="hidden w-full table-fixed border-t text-sm sm:table">
              <thead><tr>{DAYS.map((d) => <th key={d} scope="col" className="px-2 py-2 text-left text-xs font-medium text-muted-foreground">{w(d)}</th>)}</tr></thead>
              <tbody>
                {monthWeeks(month).map((week, i) => (
                  <tr key={i}>
                    {week.map((day, j) => (
                      <td key={j} className={cn("h-20 border-t border-r p-1.5 align-top last:border-r-0", !day && "bg-muted/40")}>
                        {day ? (
                          <>
                            <span className={cn("inline-grid size-6 place-items-center rounded-full text-xs tabular-nums", day === now ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground")}>{Number(day.slice(8))}</span>
                            {onDay(data, day).slice(0, 2).map((e) => (
                              <span key={e.id} title={`${w(EVENT_LABEL[e.type])}: ${e.title}`} className={cn("mt-1 block truncate rounded px-1.5 py-0.5 text-xs", e.type === "HOLIDAY" ? "bg-success-soft text-success-foreground" : e.type === "EXAM" ? "bg-warning-soft text-warning-foreground" : "bg-neutral-soft text-neutral-foreground")}>{e.title}</span>
                            ))}
                            {onDay(data, day).length > 2 ? <span className="mt-0.5 block px-1.5 text-xs text-muted-foreground">{w("{{n}} more", { n: onDay(data, day).length - 2 })}</span> : null}
                          </>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {inMonth.length ? (
              <ul className="divide-y border-t">
                {inMonth.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="text-sm font-medium">{e.title}</p>
                      <p className="text-[13px] text-muted-foreground">{whenText(e)}{e.note ? `. ${e.note}` : ""}</p>
                    </div>
                    <StatusPill tone={TONE[e.type]}>{w(EVENT_LABEL[e.type])}</StatusPill>
                    {canEdit && !e.fixed ? (
                      <div className="flex gap-2">
                        <PortalButton aria-label={`Edit ${e.title}`} onClick={() => edit(e)}>Edit</PortalButton>
                        <PortalButton aria-label={`Remove ${e.title}`} onClick={() => setRemoving(e)}>Remove</PortalButton>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionCard>
          <SectionCard title={w("Coming up")} note={coming.length ? w("The next dates, soonest first") : w("No more dates this year")}>
            <ul className="divide-y border-t">
              {coming.slice(0, 6).map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{e.title}</p>
                    <p className="text-[13px] text-muted-foreground">{whenText(e)}. {howSoon(e, now)}</p>
                  </div>
                  <StatusPill tone={TONE[e.type]}>{w(EVENT_LABEL[e.type])}</StatusPill>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
      )}

      {form ? (
        <FormDialog open onOpenChange={(open) => !open && setForm(null)} title={form.id ? "Edit date" : "Add a date"} description="Students, parents and staff see it straight away." onSubmit={save} submitLabel={saving ? "Saving…" : form.id ? "Save date" : "Add date"} saving={saving} error={problem}>
          <FormField label="Title"><Input required maxLength={120} placeholder="Holi" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></FormField>
          <FormField label="What is it?">
            <NativeSelect className="w-full" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as EventType })}>
              {(Object.keys(EVENT_LABEL) as EventType[]).map((t) => <option key={t} value={t}>{EVENT_LABEL[t]}</option>)}
            </NativeSelect>
          </FormField>
          <FieldGrid>
            <FormField label="First day"><DatePicker required value={form.startDate} onChange={(v) => setForm({ ...form, startDate: v, endDate: form.endDate < v ? v : form.endDate })} /></FormField>
            <FormField label="Last day"><DatePicker required value={form.endDate} onChange={(v) => setForm({ ...form, endDate: v })} /></FormField>
          </FieldGrid>
          <FormField label="Note (optional)"><Input maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></FormField>
        </FormDialog>
      ) : null}
      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.title}?</AlertDialogTitle>
            <AlertDialogDescription>It disappears from everyone's calendar. You can add it again later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <PortalButton onClick={() => setRemoving(null)}>Keep it</PortalButton>
            <PortalButton main onClick={() => void remove()}>Remove</PortalButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageStack>
  );
}
