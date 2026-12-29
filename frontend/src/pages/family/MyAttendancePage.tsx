import { useState } from "react";
import { useOutletContext, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, ChevronLeft, ChevronRight, Clock, Minus, X } from "lucide-react";
import { PageStack } from "@/components/data-kit";
import { LoadError, LoadingBlock, NumberCard, NumberCards, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { ChildPicker, useChild } from "@/components/portal/child";
import { FamilyAbsence } from "@/components/portal/family-absence";
import { DAY_TONE, dayText, type Attendance, type DayStatus } from "@/lib/family";
import { addMonths, monthWeeks, today } from "@/lib/school-calendar";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { useSay } from "@/lib/words";
import type { SessionCtx } from "@/pages/session/session-ctx";

const ICON = { success: Check, danger: X, warning: Clock, neutral: Minus } as const;
const CELL = { success: "bg-success-soft text-success-foreground", danger: "bg-destructive-soft text-destructive", warning: "bg-warning-soft text-warning-foreground", neutral: "bg-neutral-soft text-neutral-foreground" } as const;
const WEEKDAYS = ["2024-01-01", "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-06", "2024-01-07"];

/** Every school day of the year for one child: a month at a time, in words and colour. */
export function MyAttendancePage() {
  const { t } = useTranslation();
  const { portal, academicYearId } = useOutletContext<SessionCtx>();
  const [child, choose] = useChild(portal);
  const { data, error, loading, retry } = useApi<Attendance | null>(`/portal/attendance?studentId=${child?.studentId ?? 0}&academicYearId=${academicYearId}`);
  const name = child?.name.split(" ")[0] ?? "";
  const w = useSay();
  const [params, setParams] = useSearchParams();
  const asking = params.get("tell") === "1";
  const setAsking = (open: boolean) => setParams(open ? { tell: "1" } : {}, { replace: true });
  return (
    <PageStack>
      <PageTitle
        title={t("family.attendance")}
        summary={data?.marked ? t("attendance.summary", { name, came: data.came, marked: data.marked }) : undefined}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <ChildPicker list={portal?.children ?? []} value={child?.studentId ?? null} onChange={choose} />
            {child && portal?.kind === "parent" ? <PortalButton main onClick={() => setAsking(true)}>{w("Tell the school about an absence")}</PortalButton> : null}
          </div>
        }
      />
      {child ? <FamilyAbsence key={`a${child.studentId}`} studentId={child.studentId} yearId={academicYearId} name={name} asking={asking} setAsking={setAsking} /> : null}
      {!child ? <PageMessage title={t("family.noChild")} text={t("family.noChildText")} />
        : error ? <LoadError what={t("attendance.what")} onRetry={retry} />
        : loading ? <LoadingBlock className="h-96" />
        : !data?.marked ? <PageMessage title={t("attendance.empty")} text={t("attendance.emptyText")} />
        : <Months key={child.studentId} data={data} />}
    </PageStack>
  );
}

function Months({ data }: { data: Attendance }) {
  const { t, i18n } = useTranslation();
  const first = data.days[0]!.date.slice(0, 7);
  const last = data.days[data.days.length - 1]!.date.slice(0, 7);
  const [month, setMonth] = useState(last);
  const locale = i18n.language.startsWith("hi") ? "hi-IN" : "en-IN";
  const byDay = new Map(data.days.map((d) => [d.date, d.status]));
  const away = data.days.filter((d) => d.date.startsWith(month) && d.status !== "PRESENT").reverse();
  const inMonth = data.days.filter((d) => d.date.startsWith(month)).length;
  const title = new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const now = today();
  const weekday = (iso: string, style: "short" | "long") => new Date(`${iso}T00:00:00.000Z`).toLocaleDateString(locale, { weekday: style, timeZone: "UTC" });

  return (
    <>
      <NumberCards>
        <NumberCard lead label={t("family.attendance")} value={`${data.percent}%`} note={(data.percent ?? 0) < 75 ? t("attendance.low") : t("attendance.good")} />
        <NumberCard label={t("attendance.absent")} value={String(data.absent)} note={t("attendance.absentNote")} />
        <NumberCard label={t("attendance.leave")} value={String(data.leave)} note={t("attendance.leaveNote")} />
        <NumberCard label={t("attendance.late")} value={String(data.late)} note={t("attendance.lateNote")} />
      </NumberCards>
      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <SectionCard title={title} note={inMonth ? t("attendance.monthNote", { count: inMonth }) : t("attendance.monthEmpty")}>
          <div className="flex gap-2 px-5 pb-4">
            <PortalButton aria-label={t("attendance.before")} className="w-11 px-0" disabled={month <= first} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></PortalButton>
            <PortalButton aria-label={t("attendance.after")} className="w-11 px-0" disabled={month >= last} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></PortalButton>
          </div>
          <table className="w-full table-fixed border-t text-center text-[13px]">
            <caption className="sr-only">{t("attendance.caption", { month: title })}</caption>
            <thead>
              <tr>{WEEKDAYS.map((d) => <th key={d} scope="col" abbr={weekday(d, "long")} className="py-2 font-medium text-muted-foreground">{weekday(d, "short")}</th>)}</tr>
            </thead>
            <tbody>
              {monthWeeks(month).map((week, i) => (
                <tr key={i}>
                  {week.map((iso, j) => {
                    if (!iso) return <td key={j} />;
                    const status = byDay.get(iso);
                    const tone = status ? DAY_TONE[status] : null;
                    const Icon = tone ? ICON[tone] : null;
                    return (
                      <td key={j} className="p-1">
                        <div className={cn("grid min-h-14 content-center justify-items-center gap-0.5 rounded-[8px]", tone ? CELL[tone] : "text-muted-foreground", iso === now && "outline-2 outline-foreground")}>
                          <span className="font-medium tabular-nums">{Number(iso.slice(8))}</span>
                          {Icon ? <Icon aria-hidden className="size-4 sm:hidden" /> : null}
                          {status ? <span className="sr-only text-xs sm:not-sr-only">{t(`family.short.${status}`)}</span> : null}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t px-5 py-4 text-[13px] sm:hidden">
            {(["PRESENT", "ABSENT", "TARDY", "LEAVE"] as DayStatus[]).map((s) => { const Icon = ICON[DAY_TONE[s] as keyof typeof ICON]; return <li key={s} className="flex items-center gap-1.5"><Icon aria-hidden className="size-4" />{t(`family.short.${s}`)}</li>; })}
          </ul>
        </SectionCard>
        <SectionCard title={t("attendance.away")} note={away.length ? undefined : t("attendance.awayNone")} className="self-start">
          {away.length ? (
            <ul className="divide-y border-t">
              {away.map((d) => (
                <li key={d.date} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span>{dayText(d.date, i18n.language, true)}</span>
                  <StatusPill tone={DAY_TONE[d.status]}>{t(`family.short.${d.status}`)}</StatusPill>
                </li>
              ))}
            </ul>
          ) : null}
        </SectionCard>
      </div>
    </>
  );
}
