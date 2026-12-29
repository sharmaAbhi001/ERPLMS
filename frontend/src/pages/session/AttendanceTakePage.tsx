import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { apiGet, ApiError, isPassing } from "@/lib/api";
import type { AbsenceRequest } from "@/lib/absence";
import { classAndSection } from "@/lib/class-name";
import { withCopy } from "@/lib/device-copy";
import { sendOrKeep, useOutbox } from "@/lib/outbox";
import { useSay } from "@/lib/words";
import { LoadError, PortalButton } from "@/components/portal/portal-kit";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { CountLabel, PageStack, PersonCell, TableCard, TableEmpty, TableSkeleton } from "@/components/data-kit";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { DatePicker } from "@/components/ui/date-picker";
import { toast } from "@/components/ui/toast";
import { Check, CheckCheck, CircleCheck, ClipboardCheck, Clock, LogOut, Save, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "./session-ctx";
import { useAuth } from "@/lib/auth";
import { onDay, today, type CalendarItem } from "@/lib/school-calendar";
import { useApi } from "@/lib/use-api";
import { isAssignedOnly } from "@/lib/access";
import type { ClassOption, StudentRow } from "./students-types";
import { sessionEnrollment } from "./students-types";

const STATUSES = ["PRESENT", "ABSENT", "LEAVE", "TARDY", "EARLY_OUT", "EXCUSED"] as const;

const STATUS_UI: Record<(typeof STATUSES)[number], { label: string; icon: typeof Check; selected: string }> = {
  PRESENT: { label: "Present", icon: Check, selected: "bg-success-soft text-success-foreground" },
  ABSENT: { label: "Absent", icon: X, selected: "bg-destructive-soft text-destructive" },
  LEAVE: { label: "Leave", icon: ClipboardCheck, selected: "bg-info-soft text-info-foreground" },
  TARDY: { label: "Tardy", icon: Clock, selected: "bg-warning-soft text-warning-foreground" },
  EARLY_OUT: { label: "Early out", icon: LogOut, selected: "bg-warning-soft text-warning-foreground" },
  EXCUSED: { label: "Excused", icon: CircleCheck, selected: "bg-info-soft text-info-foreground" },
};

export function AttendanceTakePage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [date, setDate] = useState(() => today());
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  /** The list of names comes from this device because the internet is gone. */
  const [oldList, setOldList] = useState(false);
  /** Saved marks of this day: still loading, shown, or not reachable. */
  const [marksState, setMarksState] = useState<"loading" | "ready" | "unknown" | "failed">("loading");
  /** `updatedAt` of the register these marks came from; null = nobody had saved one. */
  const [basedOn, setBasedOn] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [marksRound, setMarksRound] = useState(0);
  const [told, setTold] = useState<Record<number, AbsenceRequest>>({});
  const w = useSay();
  const { user } = useAuth();
  const subject = `attendance:${schoolId}:${academicYearId}:${classId}:${sectionId}:${date}`;
  const unsentItem = useOutbox((o) => o.items.find((i) => i.subject === subject && i.state !== "sent"));
  const requests = useApi<AbsenceRequest[]>(`/attendance/absences?schoolId=${schoolId}&academicYearId=${academicYearId}`);
  const toAnswer = (requests.data ?? []).filter((r) => r.canAnswer).length;
  const calendar = useApi<CalendarItem[]>(`/calendar?schoolId=${schoolId}&academicYearId=${academicYearId}`);
  const holiday = onDay(calendar.data ?? [], date).find((e) => e.type === "HOLIDAY");

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setFailed(null);
    withCopy(user.id, `attendance:${schoolId}:${academicYearId}`, async () => {
      const [all, rows] = await Promise.all([
        apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`),
        apiGet<StudentRow[]>(`/students?schoolId=${schoolId}&academicYearId=${academicYearId}`),
      ]);
      // Kept on the device, so only what this page shows: no phone numbers, addresses or parents.
      return {
        all: all.map((c) => ({ id: c.id, className: c.className, sections: c.sections.map((x) => ({ id: x.id, sectionName: x.sectionName })) })),
        s: rows.flatMap((st): StudentRow[] => {
          const e = sessionEnrollment(st, academicYearId);
          return e ? [{ id: st.id, firstName: st.firstName, lastName: st.lastName, email: "", enrollments: [{ id: e.id, rollNumber: e.rollNumber, status: e.status, class: { id: e.class.id, className: e.class.className }, section: e.section ? { id: e.section.id, sectionName: e.section.sectionName } : null, academicYear: e.academicYear }] }] : [];
        }),
      };
    }).then(({ data: { all, s }, old }) => {
      setOldList(old);
      // Teachers: the API already returns only students in their sections, so offer
      // just those class/sections instead of the whole school.
      let c = all;
      if (isAssignedOnly(user, "attendance")) {
        const mine = new Set<string>();
        for (const st of s) {
          const e = sessionEnrollment(st, academicYearId);
          if (e?.class?.id && e.section?.id) mine.add(`${e.class.id}:${e.section.id}`);
        }
        c = all
          .map((cl) => ({ ...cl, sections: cl.sections.filter((sec) => mine.has(`${cl.id}:${sec.id}`)) }))
          .filter((cl) => cl.sections.length > 0);
      }
      setClasses(c);
      setStudents(s);
      if (c[0]) {
        setClassId(String(c[0].id));
        setSectionId(String(c[0].sections[0]?.id ?? ""));
      }
    })
      .catch((e: unknown) => setFailed(e instanceof Error ? e.message : "error"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one load per person, year and retry
  }, [schoolId, academicYearId, user?.id, round]);

  useEffect(() => {
    if (!classId || !sectionId || !date) {
      setMarks({});
      return;
    }
    let active = true;
    setChanged(false);
    setTold({});
    setMarksState("loading");
    // Marks that are still on this device are newer than what the school has.
    const mine = useOutbox.getState().items.find((i) => i.subject === subject && i.state !== "sent");
    if (mine) {
      const rows = mine.body.rows as Array<{ studentEnrollmentId: number; status: string }>;
      setMarks(Object.fromEntries(rows.map((r) => [r.studentEnrollmentId, r.status])));
      setBasedOn((mine.body.basedOn as string | null | undefined) ?? null);
      setMarksState("ready");
      return;
    }
    setMarks({});
    setBasedOn(null);
    const qs = new URLSearchParams({
      schoolId: String(schoolId),
      academicYearId: String(academicYearId),
      classId,
      sectionId,
      attendanceDate: date,
    });
    apiGet<AbsenceRequest[]>(`/attendance/absences?schoolId=${schoolId}&academicYearId=${academicYearId}&classId=${classId}&sectionId=${sectionId}&date=${date}`)
      .then((list) => active && setTold(Object.fromEntries(list.filter((r) => r.status !== "REFUSED").map((r) => [r.enrollmentId, r]))))
      .catch(() => undefined);
    apiGet<Array<{ updatedAt: string; attendanceRows: Array<{ studentEnrollmentId: number; status: string }> }>>(
      `/attendance?${qs.toString()}`,
    )
      .then((sessions) => {
        if (!active) return;
        setBasedOn(sessions[0]?.updatedAt ?? null);
        setMarksState("ready");
        const next: Record<number, string> = {};
        for (const row of sessions[0]?.attendanceRows ?? []) {
          next[row.studentEnrollmentId] = row.status;
        }
        setMarks(next);
      })
      .catch((e: unknown) => active && setMarksState(isPassing(e) ? "unknown" : "failed"));
    return () => {
      active = false;
    };
  }, [schoolId, academicYearId, classId, sectionId, date, subject, marksRound]);

  /** What a child is marked as: the mark, else leave the school allowed, else present. */
  const statusOf = (enrollmentId: number) => marks[enrollmentId] ?? (told[enrollmentId]?.status === "ALLOWED" ? "LEAVE" : "PRESENT");

  const roster = useMemo(() => {
    return students.filter((st) => {
      const e = sessionEnrollment(st, academicYearId);
      return e && String(e.class?.id) === classId && (!sectionId || String(e.section?.id) === sectionId);
    });
  }, [students, classId, sectionId, academicYearId]);

  const cls = classes.find((c) => String(c.id) === classId);

  async function save(replace = false) {
    setSaving(true);
    try {
      const className = cls ? classAndSection(cls.className, cls.sections.find((x) => String(x.id) === sectionId)?.sectionName) : "";
      const result = await sendOrKeep<{ updatedAt: string }>({ kind: "attendance", path: "/attendance", subject, about: { className, date }, body: {
        schoolId,
        academicYearId,
        classId: Number(classId),
        sectionId: Number(sectionId),
        attendanceDate: date,
        rows: roster.flatMap((st) => {
          const e = sessionEnrollment(st, academicYearId);
          if (!e) return [];
          return [{ studentEnrollmentId: e.id, status: statusOf(e.id) }];
        }),
        ...(replace ? {} : { basedOn }),
      } });
      setChanged(false);
      if (result.sent) {
        setBasedOn(result.data.updatedAt);
        setMarksState("ready");
        toast.add({ title: w("Attendance saved"), type: "success" });
      } else toast.add({ title: w("Saved on this device. It is sent when the internet is back."), type: "warning" });
    } catch (e) {
      if (e instanceof ApiError && (e.details as { reason?: string } | undefined)?.reason === "CHANGED") setChanged(true);
      else toast.add({ title: e instanceof ApiError ? e.message : w("This did not work. Please try again."), type: "error" });
    } finally {
      setSaving(false);
    }
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const st of roster) {
      const e = sessionEnrollment(st, academicYearId);
      if (!e) continue;
      const s = statusOf(e.id);
      c[s] = (c[s] ?? 0) + 1;
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- statusOf only reads marks and told
  }, [roster, marks, told, academicYearId]);
  const presentPct = roster.length ? Math.round(((counts.PRESENT ?? 0) / roster.length) * 100) : 0;

  function markAll(status: string) {
    const next: Record<number, string> = { ...marks };
    for (const st of roster) {
      const e = sessionEnrollment(st, academicYearId);
      if (e) next[e.id] = status;
    }
    setMarks(next);
  }

  return (
    <PageStack>
      <PageHeader
        icon={ClipboardCheck}
        title="Take attendance"
        description="Everyone starts as Present. Tap a status to change it, then save."
        actions={
          <Button onClick={() => void save()} disabled={saving || !roster.length || marksState === "loading" || marksState === "failed"}>
            {saving ? <Spinner data-icon="inline-start" /> : <Save data-icon="inline-start" />}
            {saving ? "Saving…" : "Save & publish"}
          </Button>
        }
      />

      {holiday ? (
        <div role="status" className="rounded-[12px] border bg-warning-soft px-5 py-4 text-sm text-warning-foreground">
          The calendar says this day is a holiday: {holiday.title}. Take attendance only if the school is open.
        </div>
      ) : null}

      {toAnswer ? (
        <Notice action={<PortalButton nativeButton={false} render={<Link to="absences" />}>{w("Open absence requests")}</PortalButton>}>
          {toAnswer === 1 ? w("1 family is waiting for an answer about an absence.") : w("{{n}} families are waiting for an answer about an absence.", { n: toAnswer })}
        </Notice>
      ) : null}
      {changed ? (
        <Notice action={<><PortalButton onClick={() => setMarksRound((n) => n + 1)}>{w("Show their marks")}</PortalButton><PortalButton disabled={saving} onClick={() => void save(true)}>{w("Save mine instead")}</PortalButton></>}>
          {w("Not saved: someone else saved this attendance after you opened it.")}
        </Notice>
      ) : null}
      {unsentItem ? <Notice>{w("These marks are on this device only. The school does not have them yet.")}</Notice>
        : marksState === "unknown" ? <Notice action={<PortalButton onClick={() => setMarksRound((n) => n + 1)}>{w("Try again")}</PortalButton>}>{w("We could not check if this day is already saved. You can mark it now; it does not replace someone else's marks.")}</Notice>
        : marksState === "failed" ? <Notice action={<PortalButton onClick={() => setMarksRound((n) => n + 1)}>{w("Try again")}</PortalButton>}>{w("The saved marks of this day could not be loaded.")}</Notice>
        : null}
      {oldList ? <Notice>{w("No internet: these names were kept on this device from last time.")}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Students" value={roster.length} hint={cls ? cls.className : undefined} loading={loading} />
        <StatCard label="Present" value={counts.PRESENT ?? 0} hint={`${presentPct}% of class`} loading={loading} />
        <StatCard label="Absent" value={counts.ABSENT ?? 0} loading={loading} />
        <StatCard
          label="Late / leave / other"
          value={roster.length - (counts.PRESENT ?? 0) - (counts.ABSENT ?? 0)}
          loading={loading}
        />
      </div>

      <TableCard
        toolbar={
          <>
            <NativeSelect
              aria-label="Class"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                const next = classes.find((c) => String(c.id) === e.target.value);
                setSectionId(String(next?.sections[0]?.id ?? ""));
              }}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.className}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Section" value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              {(cls?.sections ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  Section {s.sectionName}
                </option>
              ))}
            </NativeSelect>
            <DatePicker value={date} onChange={setDate} className="w-44" />
            <div className="ml-auto flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={!roster.length} onClick={() => markAll("PRESENT")}>
                <CheckCheck data-icon="inline-start" />
                All present
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={!roster.length} onClick={() => markAll("ABSENT")}>
                All absent
              </Button>
            </div>
          </>
        }
        footer={
          roster.length ? (
            <>
              <CountLabel count={roster.length} noun="student" />
              <span>Saving replaces any attendance already saved for this date.</span>
            </>
          ) : undefined
        }
      >
        {failed ? (
          <LoadError what={w("the class list")} onRetry={() => setRound((n) => n + 1)} />
        ) : loading ? (
          <TableSkeleton rows={8} cols={2} avatar />
        ) : !roster.length ? (
          <TableEmpty icon={Users} title="No students in this section" description="Pick another class or section, or admit students first." />
        ) : (
          <ul className="divide-y divide-border">
            {roster.map((st) => {
              const e = sessionEnrollment(st, academicYearId);
              if (!e) return null;
              const status = statusOf(e.id);
              const note = told[e.id];
              return (
                <li
                  key={st.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors",
                    status === "ABSENT" && "bg-destructive-soft/40",
                  )}
                >
                  <PersonCell name={`${st.firstName} ${st.lastName}`.trim()} sub={`Roll ${e.rollNumber}`} />
                  {note ? <p className="min-w-0 flex-1 basis-48 text-[13px] break-words text-muted-foreground">{note.status === "ALLOWED" ? w("Leave allowed. Parent says: {{reason}}", { reason: note.reason }) : w("Not answered yet. Parent says: {{reason}}", { reason: note.reason })}</p> : null}
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Status for ${st.firstName}`}>
                    {STATUSES.map((s) => {
                      const ui = STATUS_UI[s];
                      const Icon = ui.icon;
                      return (
                        <button
                          key={s}
                          type="button"
                          role="radio"
                          aria-checked={status === s}
                          onClick={() => setMarks((m) => ({ ...m, [e.id]: s }))}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
                            status === s
                              ? cn(ui.selected, "border-transparent font-medium shadow-xs")
                              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                          )}
                        >
                          <Icon className="size-3" />
                          {ui.label}
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </TableCard>
    </PageStack>
  );
}

/** One line above the class that says what is going on, with what to do about it. */
function Notice({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[12px] border bg-warning-soft px-5 py-3 text-sm text-warning-foreground">
      <p className="min-w-0 flex-1 basis-56">{children}</p>
      {action ? <div className="flex flex-wrap gap-3">{action}</div> : null}
    </div>
  );
}
