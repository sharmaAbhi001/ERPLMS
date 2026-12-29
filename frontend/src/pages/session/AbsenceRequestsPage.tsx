import { useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { FormDialog, PageStack } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ABSENCE_TONE, absenceDays, absenceText, type AbsenceRequest } from "@/lib/absence";
import { ApiError, apiPost } from "@/lib/api";
import { classAndSection } from "@/lib/class-name";
import { useApi } from "@/lib/use-api";
import { useSay } from "@/lib/words";
import type { SessionCtx } from "./session-ctx";

/** What parents told the school about days their child is away, waiting ones first. */
export function AbsenceRequestsPage() {
  const w = useSay();
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { data, error, loading, retry } = useApi<AbsenceRequest[]>(`/attendance/absences?schoolId=${schoolId}&academicYearId=${academicYearId}`);
  const [refusing, setRefusing] = useState<AbsenceRequest | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const waiting = (data ?? []).filter((r) => r.status === "WAITING").reverse();
  const answered = (data ?? []).filter((r) => r.status !== "WAITING");

  async function allow(r: AbsenceRequest) {
    setBusy(r.id);
    try {
      await apiPost(`/attendance/absences/${r.id}/answer`, { allow: true });
      toast.add({ title: w("Leave allowed. The family has been told."), type: "success" });
    } catch (e) {
      toast.add({ title: e instanceof ApiError ? e.message : w("This did not work. Please try again."), type: "error" });
    } finally {
      setBusy(null);
      retry();
    }
  }

  return (
    <PageStack>
      <PageTitle
        title={w("Absence requests")}
        summary={data ? (waiting.length === 0 ? w("No one is waiting for an answer.") : waiting.length === 1 ? w("1 family is waiting for an answer.") : w("{{n}} families are waiting for an answer.", { n: waiting.length })) : undefined}
        action={<PortalButton nativeButton={false} render={<Link to=".." relative="path" />}>{w("Take attendance")}</PortalButton>}
      />
      {error ? <LoadError what={w("absence requests")} onRetry={retry} />
        : loading ? <LoadingBlock className="h-72" />
        : !data?.length ? <PageMessage title={w("No absence requests yet")} text={w("When a parent tells the school that a child will be away, it appears here for you to answer.")} />
        : (
          <>
            <SectionCard title={w("Waiting for an answer")} note={waiting.length ? w("Allowed days count as leave, not as absent.") : w("Everything is answered.")}>
              {waiting.length ? (
                <ul className="divide-y border-t">
                  {waiting.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                      <Who r={r} />
                      {r.canAnswer ? (
                        <div className="flex flex-wrap gap-3">
                          <PortalButton disabled={busy === r.id} aria-label={w("Allow leave for {{name}}", { name: r.studentName })} onClick={() => void allow(r)}>{w("Allow leave")}</PortalButton>
                          <PortalButton disabled={busy === r.id} aria-label={w("Don't allow leave for {{name}}", { name: r.studentName })} onClick={() => setRefusing(r)}>{w("Don't allow")}</PortalButton>
                        </div>
                      ) : <p className="text-[13px] text-muted-foreground">{w("The class teacher or the office answers this.")}</p>}
                    </li>
                  ))}
                </ul>
              ) : null}
            </SectionCard>
            {answered.length ? (
              <SectionCard title={w("Answered")}>
                <ul className="divide-y border-t">
                  {answered.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                      <Who r={r} />
                      <StatusPill tone={ABSENCE_TONE[r.status]}>{absenceText(r.status)}</StatusPill>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            ) : null}
          </>
        )}
      {refusing ? <Refuse key={refusing.id} r={refusing} onDone={(saved) => { setRefusing(null); if (saved) retry(); }} /> : null}
    </PageStack>
  );
}

function Who({ r }: { r: AbsenceRequest }) {
  const w = useSay();
  return (
    <div className="min-w-0 flex-1 basis-64 text-sm">
      <p className="font-medium break-words">{r.studentName}, {classAndSection(r.className, r.sectionName)}</p>
      <p>{absenceDays(r.from, r.to)}</p>
      <p className="mt-1 break-words text-muted-foreground">{r.reason}</p>
      {r.answer ? <p className="mt-1 break-words text-muted-foreground">{w("School's answer: {{answer}}", { answer: r.answer })}</p> : null}
    </div>
  );
}

function Refuse({ r, onDone }: { r: AbsenceRequest; onDone: (saved: boolean) => void }) {
  const w = useSay();
  const [why, setWhy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onDone(false)}
      title={w("Don't allow leave for {{name}}", { name: r.studentName })}
      description={w("The family reads your reason.")}
      submitLabel={w("Send answer")}
      saving={saving}
      error={error}
      onSubmit={async (e) => {
        e.preventDefault();
        if (why.trim().length < 3) return setError(w("Write why, so the family understands."));
        setSaving(true);
        try {
          await apiPost(`/attendance/absences/${r.id}/answer`, { allow: false, answer: why.trim() });
          toast.add({ title: w("Answer sent to the family"), type: "success" });
          onDone(true);
        } catch (x) {
          setError(x instanceof ApiError ? x.message : w("This did not work. Please try again."));
          setSaving(false);
        }
      }}
    >
      <FormField label={w("Reason")}>
        <Textarea value={why} maxLength={500} onChange={(e) => setWhy(e.target.value)} />
      </FormField>
    </FormDialog>
  );
}
