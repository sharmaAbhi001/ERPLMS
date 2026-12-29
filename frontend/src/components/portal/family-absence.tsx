import { useState } from "react";
import { FieldGrid, FormDialog } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ABSENCE_TONE, absenceDays, absenceText, type Absence } from "@/lib/absence";
import { ApiError, apiPost } from "@/lib/api";
import { today } from "@/lib/school-calendar";
import { useApi } from "@/lib/use-api";
import { useSay } from "@/lib/words";

/** Parents tell the school about days away and read the answer. A student only reads. */
export function FamilyAbsence({ studentId, yearId, name, asking, setAsking }: { studentId: number; yearId: number; name: string; asking: boolean; setAsking: (open: boolean) => void }) {
  const w = useSay();
  const { data, error, loading, retry } = useApi<{ canReport: boolean; list: Absence[] }>(`/portal/absences?studentId=${studentId}&academicYearId=${yearId}`);
  const [taking, setTaking] = useState<number | null>(null);

  async function takeBack(id: number) {
    try {
      await apiPost(`/portal/absences/${id}/take-back`);
      toast.add({ title: w("Taken back. The school will not count it."), type: "success" });
    } catch (e) {
      toast.add({ title: e instanceof ApiError ? e.message : w("This did not work. Please try again."), type: "error" });
    } finally {
      setTaking(null);
      retry();
    }
  }

  if (error) return <LoadError what={w("days you told the school about")} onRetry={retry} />;
  if (loading || !data) return null;
  return (
    <>
      {data.list.length ? (
        <SectionCard title={w("Days the school was told about")}>
          <ul className="divide-y border-t">
            {data.list.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 text-sm">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{absenceDays(a.from, a.to)}</p>
                  <p className="break-words text-muted-foreground">{a.reason}</p>
                  {a.answer ? <p className="mt-1 break-words">{w("School's answer: {{answer}}", { answer: a.answer })}</p> : null}
                </div>
                <StatusPill tone={ABSENCE_TONE[a.status]}>{absenceText(a.status)}</StatusPill>
                {data.canReport && a.status === "WAITING" ? (
                  taking === a.id ? (
                    <div className="flex w-full flex-wrap items-center gap-3">
                      <p className="flex-1 basis-40">{w("Take this back? The school will not count it.")}</p>
                      <PortalButton onClick={() => setTaking(null)}>{w("Keep it")}</PortalButton>
                      <PortalButton className="text-destructive" onClick={() => void takeBack(a.id)}>{w("Yes, take it back")}</PortalButton>
                    </div>
                  ) : <PortalButton onClick={() => setTaking(a.id)}>{w("Take back")}</PortalButton>
                ) : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
      {asking && data.canReport ? <Ask studentId={studentId} yearId={yearId} name={name} onDone={(saved) => { setAsking(false); if (saved) retry(); }} /> : null}
    </>
  );
}

function Ask({ studentId, yearId, name, onDone }: { studentId: number; yearId: number; name: string; onDone: (saved: boolean) => void }) {
  const w = useSay();
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onDone(false)}
      title={w("Tell the school {{name}} is away", { name })}
      description={w("The class teacher gets a message and answers you here.")}
      submitLabel={w("Send to school")}
      saving={saving}
      error={error}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!from || !to) return setError(w("Choose the first and the last day."));
        if (to < from) return setError(w("The last day is before the first day."));
        if (reason.trim().length < 3) return setError(w("Write the reason in a few words."));
        setSaving(true);
        try {
          await apiPost("/portal/absences", { studentId, academicYearId: yearId, from, to, reason: reason.trim() });
          toast.add({ title: w("The school has been told"), type: "success" });
          onDone(true);
        } catch (x) {
          setError(x instanceof ApiError ? x.message : w("This did not work. Please try again."));
          setSaving(false);
        }
      }}
    >
      <FieldGrid>
        <FormField label={w("First day away")}>
          <DatePicker value={from} onChange={(v) => { setFrom(v); if (v > to) setTo(v); }} />
        </FormField>
        <FormField label={w("Last day away")}>
          <DatePicker value={to} onChange={setTo} />
        </FormField>
      </FieldGrid>
      <FormField label={w("Reason")}>
        <Textarea value={reason} maxLength={500} placeholder={w("For example: fever since last night")} onChange={(e) => setReason(e.target.value)} />
      </FormField>
    </FormDialog>
  );
}
