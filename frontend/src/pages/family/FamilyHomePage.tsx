import { Link, useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageStack } from "@/components/data-kit";
import { LoadError, LoadingBlock, NumberCard, NumberCards, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { ChildPicker, useChild } from "@/components/portal/child";
import { alertsOf, dayText, type Today } from "@/lib/family";
import { formatINR } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useSay } from "@/lib/words";
import { isNow, timeOf, todayKey, useMyTimetable } from "@/pages/me/MyTimetablePage";
import type { SessionCtx } from "@/pages/session/session-ctx";

/** First page of the parent and the student portal: today, what to act on, what comes next. */
export function FamilyHomePage() {
  const { t } = useTranslation();
  const { portal, academicYearId } = useOutletContext<SessionCtx>();
  const [child, choose] = useChild(portal);
  const parent = portal?.kind === "parent";
  return (
    <PageStack>
      <PageTitle
        title={child ? (parent ? child.name : t("family.hello", { name: child.name.split(" ")[0] })) : t("family.home")}
        summary={child ? [child.className, portal?.school?.schoolName].filter(Boolean).join(", ") : undefined}
        action={<ChildPicker list={portal?.children ?? []} value={child?.studentId ?? null} onChange={choose} />}
      />
      {child ? <ChildDay key={child.studentId} studentId={child.studentId} yearId={academicYearId} parent={parent} /> : <PageMessage title={t("family.noChild")} text={t("family.noChildText")} />}
    </PageStack>
  );
}

function ChildDay({ studentId, yearId, parent }: { studentId: number; yearId: number; parent: boolean }) {
  const { t, i18n } = useTranslation();
  const w = useSay();
  const { data, error, retry, loading } = useApi<Today | null>(`/portal/day?studentId=${studentId}&academicYearId=${yearId}`);
  const week = useMyTimetable(yearId, parent ? studentId : null);
  if (error) return <LoadError what={t("family.thisPage")} onRetry={retry} />;
  if (loading) return <LoadingBlock className="h-96" />;
  if (!data) return <PageMessage title={t("family.notThisYear")} text={t("family.notThisYearText")} />;

  const date = (iso: string) => dayText(iso, i18n.language);
  const alerts = alertsOf(data);
  const alertText = {
    absent: t("family.alert.absent"),
    overdue: t("family.alert.overdue", { amount: formatINR(data.fees.overdue) }),
    lateHomework: t("family.alert.lateHomework", { count: data.homework.late }),
    lowAttendance: t("family.alert.lowAttendance", { percent: data.attendance.percent }),
  };
  const holidayName = data.holiday === "SUNDAY" ? t("family.sunday") : data.holiday;

  return (
    <>
      <div className="flex flex-col gap-6">
      <NumberCards>
        <NumberCard
          lead
          label={t("family.today")}
          value={data.status ? t(`family.status.${data.status}`) : data.holiday ? t("family.holiday") : t("family.notMarked")}
          note={data.status ? dayText(data.today, i18n.language, true) : (holidayName ?? t("family.notMarkedNote"))}
        />
        <NumberCard label={t("family.attendance")} value={data.attendance.percent === null ? t("family.none") : `${data.attendance.percent}%`} note={data.attendance.marked ? t("family.cameOf", { came: data.attendance.came, marked: data.attendance.marked }) : t("family.noAttendance")} />
        <NumberCard label={t("family.feesLeft")} value={formatINR(data.fees.open)} note={data.fees.overdue > 0 ? t("family.feesLate", { amount: formatINR(data.fees.overdue) }) : data.fees.next ? t("family.feesNext", { amount: formatINR(data.fees.next.amount), date: date(data.fees.next.date) }) : t("family.feesDone")} />
        <NumberCard label={t("family.homework")} value={String(data.homework.todo)} note={data.homework.next ? (data.homework.next.dueDate ? t("family.homeworkNext", { title: data.homework.next.title, date: date(data.homework.next.dueDate) }) : data.homework.next.title) : t("family.homeworkDone")} />
      </NumberCards>

      <SectionCard title={t("family.attention")} className={alerts.length ? "max-sm:order-first" : undefined} note={alerts.length ? undefined : t("family.allGood")}>
        {alerts.length ? (
          <ul className="divide-y border-t">
            {alerts.map((a) => (
              <li key={a.key} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                <StatusPill tone={a.tone}>{t(`family.alertPill.${a.key}`)}</StatusPill>
                <p className="min-w-0 flex-1 basis-56 text-sm">{alertText[a.key]}</p>
                <PortalButton main={a === alerts[0]} nativeButton={false} render={<Link to={a.to} />}>{t(`family.alertDo.${a.key}`)}</PortalButton>
              </li>
            ))}
          </ul>
        ) : null}
        {parent ? <More to="../attendance?tell=1">{w("Tell the school about an absence")}</More> : null}
      </SectionCard>

      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ClassesToday week={week} holiday={data.holiday ? holidayName : null} />
        <div className="grid content-start gap-6">
          <SectionCard title={t("family.comingUp")} note={data.dates.length ? undefined : t("family.noDates")}>
            {data.dates.length ? (
              <ul className="divide-y border-t">
                {data.dates.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">{d.title}</p>
                      <p className="text-[13px] text-muted-foreground">{d.startDate === d.endDate ? date(d.startDate) : t("family.fromTo", { from: date(d.startDate), to: date(d.endDate) })}</p>
                    </div>
                    <StatusPill tone={d.type === "HOLIDAY" ? "success" : d.type === "EXAM" ? "warning" : "neutral"}>{t(`family.dateType.${d.type}`)}</StatusPill>
                  </li>
                ))}
              </ul>
            ) : null}
            <More to="../calendar">{t("family.openCalendar")}</More>
          </SectionCard>
          <SectionCard title={t("family.notices")} note={data.notices.length ? undefined : t("family.noNotices")}>
            {data.notices.length ? (
              <ul className="divide-y border-t">
                {data.notices.map((n) => (
                  <li key={n.id} className="px-5 py-3">
                    <p className="text-sm font-medium break-words">{n.title}</p>
                    <p className="text-[13px] text-muted-foreground">{date(n.publishedAt)}</p>
                  </li>
                ))}
              </ul>
            ) : null}
            <More to="../notices">{t("family.openNotices")}</More>
          </SectionCard>
          <SectionCard title={t("family.results")} note={data.lastExam ? t("family.lastExam", { name: data.lastExam }) : t("family.noResults")}>
            {data.lastExam ? <More to="../my-results">{t("family.openResults")}</More> : null}
          </SectionCard>
        </div>
      </div>
    </>
  );
}

function More({ to, children }: { to: string; children: string }) {
  return <div className="border-t px-5 py-4"><PortalButton nativeButton={false} render={<Link to={to} />}>{children}</PortalButton></div>;
}

function ClassesToday({ week, holiday }: { week: ReturnType<typeof useMyTimetable>; holiday: string | null }) {
  const { t } = useTranslation();
  if (week.loading) return <LoadingBlock className="h-72" />;
  const rows = (week.data?.periods ?? []).map((p) => ({ p, slots: week.data!.entries.filter((e) => e.periodId === p.id && e.dayOfWeek === todayKey()) }));
  const any = !holiday && rows.some((r) => r.slots.length);
  return (
    <SectionCard title={t("family.day.title")} className="self-start" note={any ? undefined : holiday ? t("family.day.holiday", { name: holiday }) : week.error ? t("family.day.failed") : week.data?.entries.length ? t("family.day.none") : t("family.day.unpublished")}>
      {any ? (
        <ol className="divide-y border-t">
          {rows.map(({ p, slots }) => (
            <li key={p.id} className="flex items-center gap-4 px-5 py-3">
              <p className="w-20 shrink-0 text-[13px] text-muted-foreground tabular-nums">{timeOf(p.startTime)}</p>
              <div className="min-w-0 flex-1 text-sm">
                {slots.length ? slots.map((x) => (
                  <div key={x.id}>
                    <p className="font-medium">{x.subject.subjectName}</p>
                    <p className="text-[13px] text-muted-foreground">{[x.teacherName, x.roomNumber ? t("family.day.room", { room: x.roomNumber }) : null].filter(Boolean).join(", ")}</p>
                  </div>
                )) : <p className="text-muted-foreground">{t("family.day.free")}</p>}
              </div>
              {isNow(p) ? <StatusPill tone="warning">{t("family.day.now")}</StatusPill> : null}
            </li>
          ))}
        </ol>
      ) : null}
      <More to="../timetable">{t("family.day.week")}</More>
    </SectionCard>
  );
}
