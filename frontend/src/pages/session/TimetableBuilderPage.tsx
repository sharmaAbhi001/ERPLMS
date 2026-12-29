import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { CalendarClock, Clock, Plus } from "lucide-react";
import { apiGet, apiPost, apiPut, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { PageStack, SectionCard, TableCard, TableEmpty, TableSkeleton } from "@/components/data-kit";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "./session-ctx";
import type { ClassOption } from "./students-types";

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const;

type Period = { id: number; periodName: string; periodNumber: number; startTime?: string; endTime?: string };
type Subject = { id: number; subjectName: string };
type Teacher = { id: number; firstName: string; lastName: string };
type Entry = { id: number; dayOfWeek: string; periodId: number; subjectId: number; teacherId: number };
type Timetable = { id: number; timetableName: string; classId: number; sectionId: number; entries: Entry[] };

function timeLabel(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export function TimetableBuilderPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [tts, setTts] = useState<Timetable[]>([]);
  const [ttId, setTtId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [periodName, setPeriodName] = useState("");
  const [addingPeriod, setAddingPeriod] = useState(false);
  const [savingCell, setSavingCell] = useState<string | null>(null);

  async function load() {
    const [p, s, t, c, tables] = await Promise.all([
      apiGet<Period[]>(`/timetable/periods?schoolId=${schoolId}`),
      apiGet<Subject[]>(`/subjects?schoolId=${schoolId}`),
      apiGet<Teacher[]>(`/teachers?schoolId=${schoolId}`),
      apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`),
      apiGet<Timetable[]>(`/timetable?schoolId=${schoolId}&academicYearId=${academicYearId}`),
    ]);
    setPeriods(p);
    setSubjects(s);
    setTeachers(t);
    setClasses(c);
    setTts(tables);
    if (!ttId && tables[0]) setTtId(String(tables[0].id));
    if (!classId && c[0]) {
      setClassId(String(c[0].id));
      setSectionId(String(c[0].sections[0]?.id ?? ""));
    }
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [schoolId, academicYearId]);

  const tt = tts.find((x) => String(x.id) === ttId);
  const cls = classes.find((c) => String(c.id) === classId);
  const subjectName = (id: number) => subjects.find((s) => s.id === id)?.subjectName ?? "";
  const teacherName = (id: number) => {
    const t = teachers.find((x) => x.id === id);
    return t ? `${t.firstName} ${t.lastName}`.trim() : "";
  };
  const filled = tt?.entries.length ?? 0;
  const totalSlots = DAYS.length * periods.length;

  function cell(day: string, periodId: number) {
    return tt?.entries.find((e) => e.dayOfWeek === day && e.periodId === periodId);
  }

  async function createTimetable() {
    setCreating(true);
    try {
      await apiPost("/timetable", {
        schoolId,
        academicYearId,
        classId: Number(classId),
        sectionId: Number(sectionId),
        timetableName: `${cls?.className ?? "Class"}-${sectionId}`,
        timetableCode: `TT${Date.now().toString().slice(-6)}`,
      });
      await load();
      toast.add({ title: "Timetable created", type: "success" });
    } catch (err) {
      toast.add({ title: err instanceof ApiError ? err.message : "Could not create timetable", type: "error" });
    } finally {
      setCreating(false);
    }
  }

  async function addPeriod() {
    setAddingPeriod(true);
    try {
      const name = periodName.trim() || `Period ${periods.length + 1}`;
      const start = new Date();
      start.setHours(8 + periods.length, 0, 0, 0);
      const end = new Date(start.getTime() + 45 * 60000);
      await apiPost("/timetable/periods", {
        schoolId,
        periodName: name,
        periodNumber: periods.length + 1,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      });
      setPeriodName("");
      await load();
    } catch (err) {
      toast.add({ title: err instanceof ApiError ? err.message : "Could not add period", type: "error" });
    } finally {
      setAddingPeriod(false);
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.timetable}
        title="Timetable"
        description="Pick a subject and teacher for each period. A teacher can't be booked in two places at once."
        actions={
          <Button onClick={() => void createTimetable()} disabled={creating || !classId || !sectionId}>
            {creating ? <Spinner data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
            New timetable
          </Button>
        }
      />

      <TableCard
        toolbar={
          <>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Timetable
              <NativeSelect className="min-w-[12rem]" value={ttId} onChange={(e) => setTtId(e.target.value)}>
                <option value="">Select timetable</option>
                {tts.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.timetableName}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <span className="hidden h-6 w-px bg-border sm:block" />
            <span className="text-sm text-muted-foreground">New for</span>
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
            {tt && totalSlots ? (
              <span className="ml-auto text-sm text-muted-foreground tabular-nums">
                {filled} of {totalSlots} periods filled
              </span>
            ) : null}
          </>
        }
      >
        {loading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : !periods.length ? (
          <TableEmpty
            icon={Clock}
            title="No bell periods yet"
            description="Add the school's periods below (Period 1, Period 2…) to start building the timetable."
          />
        ) : !tt ? (
          <TableEmpty
            icon={CalendarClock}
            title="No timetable selected"
            description="Choose a timetable above, or create one for a class and section."
          />
        ) : (
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-24 border-b border-border bg-muted px-3 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Day
                </th>
                {periods.map((p) => (
                  <th
                    key={p.id}
                    className="min-w-[11rem] border-b border-border bg-muted/50 px-2 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    <span className="block font-semibold tracking-wide text-foreground uppercase">{p.periodName}</span>
                    {p.startTime ? (
                      <span className="font-normal">
                        {timeLabel(p.startTime)} – {timeLabel(p.endTime)}
                      </span>
                    ) : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((day) => (
                <tr key={day}>
                  <td className="sticky left-0 z-10 border-b border-border bg-card px-3 py-2 text-xs font-semibold tracking-wide uppercase">
                    {day.slice(0, 3)}
                  </td>
                  {periods.map((p) => {
                    const entry = cell(day, p.id);
                    const key = `${day}:${p.id}`;
                    return (
                      <td key={p.id} className="border-b border-border p-1.5 align-top">
                        <div
                          className={cn(
                            "relative rounded-lg border px-2 py-1.5 transition-colors",
                            entry ? "border-primary/20 bg-primary/5" : "border-dashed border-border hover:border-primary/40",
                          )}
                        >
                          {entry ? (
                            <>
                              <p className="truncate text-xs font-semibold text-primary">{subjectName(entry.subjectId)}</p>
                              <p className="truncate text-[11px] text-muted-foreground">{teacherName(entry.teacherId)}</p>
                            </>
                          ) : (
                            <p className="py-1.5 text-xs text-muted-foreground">+ Assign</p>
                          )}
                          {savingCell === key ? (
                            <Spinner className="absolute top-1.5 right-1.5 size-3.5 text-muted-foreground" />
                          ) : null}
                          <select
                            aria-label={`${day} ${p.periodName}`}
                            className="absolute inset-0 cursor-pointer opacity-0"
                            value={entry ? `${entry.subjectId}:${entry.teacherId}` : ""}
                            onChange={(e) => {
                              if (!tt || !e.target.value) return;
                              const [subjectId, teacherId] = e.target.value.split(":").map(Number);
                              setSavingCell(key);
                              void apiPut("/timetable/entries", {
                                timetableId: tt.id,
                                dayOfWeek: day,
                                periodId: p.id,
                                subjectId,
                                teacherId,
                              })
                                .then(() => load())
                                .catch((err) => {
                                  toast.add({ title: err instanceof ApiError ? err.message : "Clash", type: "error" });
                                })
                                .finally(() => setSavingCell(null));
                            }}
                          >
                            <option value="">—</option>
                            {subjects.map((s) => (
                              <optgroup key={s.id} label={s.subjectName}>
                                {teachers.map((t) => (
                                  <option key={`${s.id}:${t.id}`} value={`${s.id}:${t.id}`}>
                                    {s.subjectName} · {t.firstName} {t.lastName}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>

      <SectionCard
        title="Bell periods"
        description="Each new period starts an hour after the previous one and lasts 45 minutes. Edit exact times under Periods."
        icon={Clock}
      >
        <div className="flex flex-wrap items-center gap-2">
          {periods.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs"
            >
              <span className="font-medium">{p.periodName}</span>
              {p.startTime ? <span className="text-muted-foreground">{timeLabel(p.startTime)}</span> : null}
            </span>
          ))}
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addPeriod();
            }}
          >
            <Input
              value={periodName}
              onChange={(e) => setPeriodName(e.target.value)}
              placeholder={`Period ${periods.length + 1}`}
              className="h-8 w-36"
            />
            <Button type="submit" size="sm" variant="outline" disabled={addingPeriod}>
              {addingPeriod ? <Spinner data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              Add period
            </Button>
          </form>
        </div>
      </SectionCard>
    </PageStack>
  );
}
