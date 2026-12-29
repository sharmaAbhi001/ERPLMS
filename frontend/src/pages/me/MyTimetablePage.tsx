import { useSay } from "@/lib/words";
import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { CalendarDays, DoorOpen, MapPin, UserRound } from "lucide-react";
import { apiGet } from "@/lib/api";
import { ChildPicker, useChild } from "@/components/portal/child";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { PageStack, SectionCard } from "@/components/data-kit";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "@/pages/session/session-ctx";

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

export type TimetablePeriod = {
  id: number;
  periodName: string;
  periodNumber: number;
  startTime: string;
  endTime: string;
};

export type TimetableSlot = {
  id: number;
  dayOfWeek: string;
  periodId: number;
  roomNumber?: string | null;
  subject: { id: number; subjectName: string; subjectCode: string };
  /** Section timetable: who teaches it. */
  teacherName?: string;
  /** Teacher timetable: which class. */
  sectionName?: string;
};

export type MyTimetable = {
  kind: "section" | "teacher" | "none";
  title: string | null;
  student?: { id: number; name: string };
  periods: TimetablePeriod[];
  days: string[];
  entries: TimetableSlot[];
};

const DAY_LABEL: Record<string, string> = {
  MONDAY: "Mon",
  TUESDAY: "Tue",
  WEDNESDAY: "Wed",
  THURSDAY: "Thu",
  FRIDAY: "Fri",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};
const JS_DAY = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

export function todayKey() {
  return JS_DAY[new Date().getDay()];
}

export function timeOf(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function minutesOfDay(value: string) {
  const d = new Date(value);
  return d.getHours() * 60 + d.getMinutes();
}

/** True when now falls inside the period (by wall-clock time). */
export function isNow(p: TimetablePeriod) {
  const now = new Date();
  const m = now.getHours() * 60 + now.getMinutes();
  return m >= minutesOfDay(p.startTime) && m < minutesOfDay(p.endTime);
}

export function useMyTimetable(academicYearId: number, studentId?: number | null) {
  const [data, setData] = useState<MyTimetable | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    const q = new URLSearchParams({ academicYearId: String(academicYearId) });
    if (studentId) q.set("studentId", String(studentId));
    apiGet<MyTimetable>(`/me/timetable?${q}`)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [academicYearId, studentId]);
  return { data, error, loading: !data && !error };
}

/** Days that actually have classes, in week order (always Mon–Fri at least). */
function activeDays(t: MyTimetable) {
  const used = new Set(t.entries.map((e) => e.dayOfWeek));
  return t.days.filter((d, i) => i < 5 || used.has(d));
}

function slotMap(t: MyTimetable) {
  const map = new Map<string, TimetableSlot[]>();
  for (const e of t.entries) {
    const k = `${e.dayOfWeek}:${e.periodId}`;
    map.set(k, [...(map.get(k) ?? []), e]);
  }
  return map;
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

const SUBJECT_TONES = [
  "bg-primary/10 text-primary border-primary/20",
  "bg-info-soft text-info-foreground border-info/20",
  "bg-success-soft text-success-foreground border-success/20",
  "bg-warning-soft text-warning-foreground border-warning/20",
  "bg-accent text-accent-foreground border-border",
];

function toneFor(subjectId: number) {
  return SUBJECT_TONES[subjectId % SUBJECT_TONES.length];
}

function SlotCard({ slot, compact }: { slot: TimetableSlot; compact?: boolean }) {
  const w = useSay();
  return (
    <div className={cn("flex h-full flex-col gap-0.5 rounded-lg border px-2.5 py-2", toneFor(slot.subject.id))}>
      <p className="truncate text-sm font-semibold leading-tight">{slot.subject.subjectName}</p>
      {!compact ? (
        <p className="truncate text-xs">
          {slot.sectionName ?? slot.teacherName ?? slot.subject.subjectCode}
        </p>
      ) : null}
      {slot.roomNumber ? <p className="truncate text-xs">{w("Room {{room}}", { room: slot.roomNumber })}</p> : null}
    </div>
  );
}

/** Desktop grid: periods down the side, days across. */
export function WeekGrid({ data }: { data: MyTimetable }) {
  const w = useSay();
  const days = activeDays(data);
  const map = slotMap(data);
  const today = todayKey();
  return (
    <div className="overflow-x-auto" role="region" aria-label={w("Timetable")} tabIndex={0}>
      <table className="w-full min-w-[720px] border-separate border-spacing-1.5 text-left">
        <thead>
          <tr>
            <th className="w-36 px-2 py-1 text-xs font-medium text-muted-foreground">{w("Period")}</th>
            {days.map((d) => (
              <th
                key={d}
                className={cn(
                  "rounded-md px-2 py-1.5 text-xs font-semibold tracking-wide uppercase",
                  d === today ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {w(DAY_LABEL[d] ?? d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.periods.map((p) => (
            <tr key={p.id}>
              <td className="px-2 align-top">
                <p className="text-sm font-medium">{p.periodName}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {timeOf(p.startTime)} – {timeOf(p.endTime)}
                </p>
              </td>
              {days.map((d) => {
                const slots = map.get(`${d}:${p.id}`) ?? [];
                return (
                  <td key={d} className={cn("h-16 align-top", d === today && "bg-primary/[0.03]")}>
                    {slots.length ? (
                      <div className="flex h-full flex-col gap-1">
                        {slots.map((s) => (
                          <SlotCard key={s.id} slot={s} />
                        ))}
                      </div>
                    ) : (
                      <div className="h-full rounded-lg border border-dashed border-border/70" />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One day as a list; used on phones and for "Today" on the home pages. */
export function DayList({ data, day, highlightNow }: { data: MyTimetable; day: string; highlightNow?: boolean }) {
  const w = useSay();
  const map = slotMap(data);
  const rows = data.periods.map((p) => ({ p, slots: map.get(`${day}:${p.id}`) ?? [] }));
  if (!rows.some((r) => r.slots.length)) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{w("No classes scheduled.")}</p>;
  }
  return (
    <ol className="flex flex-col gap-2">
      {rows.map(({ p, slots }) => {
        const now = highlightNow && isNow(p);
        return (
          <li
            key={p.id}
            className={cn(
              "flex items-stretch gap-3 rounded-xl border border-border bg-card p-3",
              now && "border-primary ring-2 ring-primary/15",
            )}
          >
            <div className="w-20 shrink-0">
              <p className="text-xs font-medium text-muted-foreground">{p.periodName}</p>
              <p className="text-sm font-semibold tabular-nums">{timeOf(p.startTime)}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{timeOf(p.endTime)}</p>
            </div>
            <div className="min-w-0 flex-1">
              {slots.length ? (
                slots.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className={cn("size-2.5 shrink-0 rounded-full border", toneFor(s.subject.id))} />
                    <p className="font-medium">{s.subject.subjectName}</p>
                    {s.teacherName ? (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <UserRound className="size-3.5" /> {s.teacherName}
                      </span>
                    ) : null}
                    {s.sectionName ? (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <DoorOpen className="size-3.5" /> {s.sectionName}
                      </span>
                    ) : null}
                    {s.roomNumber ? (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="size-3.5" /> {w("Room {{room}}", { room: s.roomNumber })}
                      </span>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">{w("Free")}</p>
              )}
            </div>
            {now ? <Badge className="self-center">{w("Now")}</Badge> : null}
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function MyTimetablePage() {
  const w = useSay();
  const { academicYearId, portal } = useOutletContext<SessionCtx>();
  const children = portal?.children ?? [];
  const isParent = portal?.kind === "parent";
  const [child, choose] = useChild(portal);
  const { data, error, loading } = useMyTimetable(academicYearId, isParent ? child?.studentId : null);
  const [day, setDay] = useState(todayKey());
  const days = useMemo(() => (data ? activeDays(data) : []), [data]);
  const shownDay = days.includes(day) ? day : days[0];

  const totalPeriods = data?.entries.length ?? 0;
  const description =
    data?.kind === "teacher"
      ? w("{{n}} periods a week across your classes", { n: totalPeriods })
      : data?.title
        ? `${data.title}${data.student && isParent ? `, ${data.student.name}` : ""}`
        : w("Your weekly class schedule");

  return (
    <PageStack>
      <PageHeader
        title={data?.kind === "teacher" ? w("My timetable") : w("Timetable")}
        description={description}
        icon={CalendarDays}
        actions={
          isParent ? <ChildPicker list={children} value={child?.studentId ?? null} onChange={choose} /> : undefined
        }
      />

      {error ? (
        <PageEmpty icon={CalendarDays} title={w("Could not load {{what}}", { what: w("the timetable") })} description={error} />
      ) : loading || !data ? (
        <SectionCard title={w("This week")} icon={CalendarDays}>
          <div className="grid gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        </SectionCard>
      ) : !data.entries.length ? (
        <PageEmpty
          icon={CalendarDays}
          title={w("No timetable yet")}
          description={
            data.kind === "teacher"
              ? w("You have not been given any periods yet.")
              : w("Your school has not published a timetable for this class yet.")
          }
        />
      ) : (
        <>
          {/* Phones: one day at a time */}
          <div className="md:hidden">
            <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === shownDay}
                  onClick={() => setDay(d)}
                  className={cn(
                    "h-11 shrink-0 rounded-full border px-4 text-sm font-medium",
                    d === shownDay
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {d === todayKey() ? w("{{day}}, today", { day: w(DAY_LABEL[d] ?? d) }) : w(DAY_LABEL[d] ?? d)}
                </button>
              ))}
            </div>
            <DayList data={data} day={shownDay} highlightNow={shownDay === todayKey()} />
          </div>
          {/* Desktop: whole week */}
          <SectionCard
            title={w("This week")}
            description={data.title ?? undefined}
            icon={CalendarDays}
            className="hidden md:flex"
            contentClassName="p-3"
          >
            <WeekGrid data={data} />
          </SectionCard>
        </>
      )}
    </PageStack>
  );
}
