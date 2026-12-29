import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { apiGet, apiPost, ApiError } from "@/lib/api";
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
import { onDay, type CalendarItem } from "@/lib/school-calendar";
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
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const calendar = useApi<CalendarItem[]>(`/calendar?schoolId=${schoolId}&academicYearId=${academicYearId}`);
  const holiday = onDay(calendar.data ?? [], date).find((e) => e.type === "HOLIDAY");

  useEffect(() => {
    setLoading(true);
    void Promise.all([
      apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`),
      apiGet<StudentRow[]>(`/students?schoolId=${schoolId}&academicYearId=${academicYearId}`),
    ]).then(([all, s]) => {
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
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [schoolId, academicYearId]);

  useEffect(() => {
    if (!classId || !sectionId || !date) {
      setMarks({});
      return;
    }
    const qs = new URLSearchParams({
      schoolId: String(schoolId),
      academicYearId: String(academicYearId),
      classId,
      sectionId,
      attendanceDate: date,
    });
    apiGet<Array<{ attendanceRows: Array<{ studentEnrollmentId: number; status: string }> }>>(
      `/attendance?${qs.toString()}`,
    )
      .then((sessions) => {
        const next: Record<number, string> = {};
        for (const row of sessions[0]?.attendanceRows ?? []) {
          next[row.studentEnrollmentId] = row.status;
        }
        setMarks(next);
      })
      .catch(() => setMarks({}));
  }, [schoolId, academicYearId, classId, sectionId, date]);

  const roster = useMemo(() => {
    return students.filter((st) => {
      const e = sessionEnrollment(st, academicYearId);
      return e && String(e.class?.id) === classId && (!sectionId || String(e.section?.id) === sectionId);
    });
  }, [students, classId, sectionId, academicYearId]);

  const cls = classes.find((c) => String(c.id) === classId);

  async function save() {
    setSaving(true);
    try {
      await apiPost("/attendance", {
        schoolId,
        academicYearId,
        classId: Number(classId),
        sectionId: Number(sectionId),
        attendanceDate: date,
        rows: roster.flatMap((st) => {
          const e = sessionEnrollment(st, academicYearId);
          if (!e) return [];
          return [{ studentEnrollmentId: e.id, status: marks[e.id] ?? "PRESENT" }];
        }),
      });
      toast.add({ title: "Attendance saved", type: "success" });
    } catch (e) {
      toast.add({ title: e instanceof ApiError ? e.message : "Save failed", type: "error" });
    } finally {
      setSaving(false);
    }
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const st of roster) {
      const e = sessionEnrollment(st, academicYearId);
      if (!e) continue;
      const s = marks[e.id] ?? "PRESENT";
      c[s] = (c[s] ?? 0) + 1;
    }
    return c;
  }, [roster, marks, academicYearId]);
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
          <Button onClick={() => void save()} disabled={saving || !roster.length}>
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
        {loading ? (
          <TableSkeleton rows={8} cols={2} avatar />
        ) : !roster.length ? (
          <TableEmpty icon={Users} title="No students in this section" description="Pick another class or section, or admit students first." />
        ) : (
          <ul className="divide-y divide-border">
            {roster.map((st) => {
              const e = sessionEnrollment(st, academicYearId);
              if (!e) return null;
              const status = marks[e.id] ?? "PRESENT";
              return (
                <li
                  key={st.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors",
                    status === "ABSENT" && "bg-destructive-soft/40",
                  )}
                >
                  <PersonCell name={`${st.firstName} ${st.lastName}`.trim()} sub={`Roll ${e.rollNumber}`} />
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
