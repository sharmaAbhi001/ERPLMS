import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { resolveModulesForSchools } from "../../common/entitlements";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { isLowAttendance, isLowFees, pct, schoolStatus } from "../../common/schoolStatus";
import { getUserOrgId } from "../../common/tenant";
import { CACHE_TTL, cacheGetOrSet, cacheKeys } from "../../infrastructure/cache";
import type { AuthUser } from "../../types/express";
import { CLASS_LEVELS, classLevel } from "./class-level";
import * as q from "./org-reports.queries";
import { isoDay, monthKey, monthName, pickYear, reportDay, schoolToday } from "./report-dates";

export type ReportQuery = { schoolId?: number; year?: string; organizationId?: number };

/** What a problem is about; the portal turns it into the page its Open button goes to. */
type AttentionTopic = "fees" | "attendance" | "exams" | "school";
type Attention = {
  schoolId: number;
  schoolName: string;
  topic: AttentionTopic;
  tone: "danger" | "warning" | "neutral";
  statusLabel: string;
  title: string;
  detail: string;
};

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
const sum = <T>(rows: T[], f: (row: T) => number) => rows.reduce((total, row) => total + f(row), 0);

export class OrgReportsService {
  /** Resolves whose schools may be read. A foreign school id fails here, before any figures. */
  private async scope(user: AuthUser, query: ReportQuery) {
    const organizationId = user.isSuperAdmin ? query.organizationId : getUserOrgId(user);
    if (!organizationId) throw new AppError("organizationId required", 400);
    const schoolId = user.schoolId ?? query.schoolId ?? null;
    if (query.schoolId) {
      const school = await assertSchoolAccess(user, query.schoolId);
      if (school.organizationId !== organizationId) throw new AppError("Access denied", 403);
    }
    return { organizationId, schoolId, onlySchoolId: user.schoolId };
  }

  /** Schools and year names for the portal header. */
  async options(user: AuthUser, query: ReportQuery) {
    const { organizationId, onlySchoolId } = await this.scope(user, query);
    const schools = await prisma.school.findMany({
      where: { organizationId, ...(onlySchoolId ? { id: onlySchoolId } : {}) },
      select: { id: true, schoolName: true, academicYears: { select: { academicYear: true, startDate: true } } },
      orderBy: { schoolName: "asc" },
    });
    const years = new Map<string, number>();
    for (const y of schools.flatMap((s) => s.academicYears)) {
      years.set(y.academicYear, Math.max(years.get(y.academicYear) ?? 0, y.startDate.getTime()));
    }
    return {
      schools: schools.map((s) => ({ id: s.id, name: s.schoolName })),
      years: [...years].sort((a, b) => b[1] - a[1]).map(([name]) => name),
    };
  }

  /** Everything about one school that the overview figures do not already say. */
  async school(user: AuthUser, schoolId: number, yearName?: string) {
    await assertSchoolAccess(user, schoolId);
    const s = await prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: {
        id: true, schoolName: true, schoolCode: true, status: true, boardType: true, principalName: true,
        schoolAddress: true, schoolCity: true, schoolState: true, schoolZipCode: true,
        schoolPhoneNumber: true, schoolEmail: true, schoolWebsite: true,
        academicYears: { orderBy: { startDate: "desc" }, include: { _count: { select: { studentEnrollments: { where: { status: "ACTIVE" } } } } } },
      },
    });
    const year = pickYear(s.academicYears, schoolToday(), yearName);
    const classes = year ? await q.studentsByClass(year.id) : [];
    const levels = new Map<string, number>();
    for (const c of classes) levels.set(classLevel(c.className), (levels.get(classLevel(c.className)) ?? 0) + c.students);
    return {
      id: s.id,
      name: s.schoolName,
      code: s.schoolCode,
      active: s.status === "ACTIVE",
      board: s.boardType,
      principal: s.principalName,
      address: [s.schoolAddress, s.schoolCity, s.schoolState, s.schoolZipCode].filter(Boolean).join(", ") || null,
      street: s.schoolAddress,
      city: s.schoolCity,
      state: s.schoolState,
      pin: s.schoolZipCode,
      phone: s.schoolPhoneNumber,
      email: s.schoolEmail,
      website: s.schoolWebsite,
      year: year ? { id: year.id, name: year.academicYear } : null,
      levels: CLASS_LEVELS.flatMap((name) => (levels.has(name) ? [{ name, students: levels.get(name)! }] : [])),
      years: s.academicYears.map((y) => ({
        id: y.id, name: y.academicYear, status: y.status, isCurrent: y.isCurrent,
        startDate: isoDay(y.startDate), endDate: isoDay(y.endDate), students: y._count.studentEnrollments,
      })),
    };
  }

  /** Schools in view with their working year: the start of every single-subject report. */
  private async setting(user: AuthUser, query: ReportQuery) {
    const scope = await this.scope(user, query);
    const today = schoolToday();
    const all = await prisma.school.findMany({
      where: { organizationId: scope.organizationId, ...(scope.schoolId ? { id: scope.schoolId } : {}) },
      select: {
        id: true,
        schoolName: true,
        academicYears: { select: { id: true, schoolId: true, academicYear: true, startDate: true, endDate: true, status: true, isCurrent: true } },
      },
      orderBy: { schoolName: "asc" },
    });
    const modules = await resolveModulesForSchools(scope.organizationId, all.map((s) => s.id));
    const schools = all.map((s) => {
      const year = pickYear(s.academicYears, today, query.year);
      return { id: s.id, name: s.schoolName, year: year ? { id: year.id, name: year.academicYear, endDate: year.endDate } : null, modules: modules.get(s.id)! };
    });
    const day = reportDay(today, schools.flatMap((s) => (s.year ? [s.year.endDate] : [])));
    return { ...scope, today, day, schools };
  }

  private yearIds(schools: Array<{ year: { id: number } | null; modules: Set<string> }>, module: string) {
    return schools.flatMap((s) => (s.year && s.modules.has(module) ? [s.year.id] : []));
  }

  async fees(user: AuthUser, query: ReportQuery) {
    const at = await this.setting(user, query);
    const yearIds = this.yearIds(at.schools, "FEES");
    const [monthRows, ages] = await Promise.all([q.feesByMonth(yearIds, at.day), q.unpaidByAge(yearIds, at.day)]);
    const month = monthKey(at.day);

    const schools = at.schools.map((s) => {
      const base = { id: s.id, name: s.name, yearId: s.year?.id ?? null, inPlan: s.modules.has("FEES") };
      const rows = monthRows.filter((r) => r.schoolId === s.id);
      const now = rows.find((r) => r.month === month);
      const before = rows.filter((r) => r.month < month);
      return {
        ...base,
        hasFees: rows.length > 0,
        due: now?.dueSoFar ?? 0,
        collected: now?.collectedSoFar ?? 0,
        pct: now ? pct(now.collectedSoFar, now.dueSoFar) : null,
        /** Everything unpaid for this month, including fees whose due date is still to come. */
        toCollect: now ? now.due - now.collected : 0,
        overdue: sum(before, (r) => r.due - r.collected),
        outstanding: sum(rows, (r) => r.due - r.collected),
        studentsOwing: ages.find((a) => a.schoolId === s.id && a.monthsLate === null)?.students ?? 0,
      };
    });
    const due = sum(schools, (s) => s.due);
    const collected = sum(schools, (s) => s.collected);
    return {
      day: isoDay(at.day),
      today: isoDay(at.today),
      month: { key: month, name: monthName(month) },
      schools,
      totals: {
        due, collected, pct: pct(collected, due),
        toCollect: sum(schools, (s) => s.toCollect),
        overdue: sum(schools, (s) => s.overdue),
        outstanding: sum(schools, (s) => s.outstanding),
        studentsOwing: sum(schools, (s) => s.studentsOwing),
      },
      ages: [0, 1, 2, 3].map((monthsLate) => {
        const rows = ages.filter((a) => a.monthsLate === monthsLate);
        return { monthsLate, amount: sum(rows, (r) => r.amount), students: sum(rows, (r) => r.students) };
      }),
    };
  }

  async attendance(user: AuthUser, query: ReportQuery) {
    const at = await this.setting(user, query);
    const yearIds = this.yearIds(at.schools, "ATTENDANCE");
    const [latest, sections, days] = await Promise.all([
      q.latestAttendance(yearIds, at.day),
      q.sectionsBySchool(yearIds),
      q.attendanceByDay(yearIds, at.day),
    ]);
    const schools = at.schools.map((s) => {
      const a = latest.get(s.id);
      return {
        id: s.id, name: s.name, yearId: s.year?.id ?? null, inPlan: s.modules.has("ATTENDANCE"),
        day: a ? isoDay(a.day) : null,
        attended: a?.attended ?? 0, absent: a?.absent ?? 0, onLeave: a?.onLeave ?? 0, late: a?.late ?? 0, total: a?.total ?? 0,
        pct: a ? pct(a.attended, a.total) : null,
        low: isLowAttendance(a ? pct(a.attended, a.total) : null),
        sectionsMarked: a?.marked ?? 0,
        sectionsTotal: sections.get(s.id) ?? 0,
      };
    });
    // Same rule as the overview: only the latest day is added up, never a mix of days.
    const day = schools.map((s) => s.day).filter((d) => d !== null).sort().at(-1) ?? null;
    const on = schools.filter((s) => s.day !== null && s.day === day);
    const sectionsTotal = sum(schools, (s) => s.sectionsTotal);
    const sectionsMarked = sum(on, (s) => s.sectionsMarked);
    const total = sum(on, (s) => s.total);
    return {
      day,
      isToday: day === isoDay(at.today),
      today: isoDay(at.today),
      schools,
      totals: {
        pct: pct(sum(on, (s) => s.attended), total),
        attended: sum(on, (s) => s.attended), absent: sum(on, (s) => s.absent), onLeave: sum(on, (s) => s.onLeave), late: sum(on, (s) => s.late),
        total, sectionsMarked, sectionsTotal,
        sectionsNotMarked: Math.max(0, sectionsTotal - sectionsMarked),
      },
      days: days.slice(0, 6).map((d) => ({ day: isoDay(d.day), pct: pct(d.attended, d.total), missing: d.total - d.attended, total: d.total, sectionsMarked: d.marked })),
    };
  }

  async exams(user: AuthUser, query: ReportQuery) {
    const at = await this.setting(user, query);
    const rows = await q.marksBySubject(this.yearIds(at.schools, "EXAMS"), at.day);
    const summary = (list: q.SubjectMarks[]) => {
      const entered = sum(list, (r) => r.entered);
      return {
        expected: sum(list, (r) => r.expected),
        entered,
        published: sum(list, (r) => r.published),
        average: entered ? Math.round(sum(list, (r) => r.pctSum) / entered) : null,
        passedPct: pct(sum(list, (r) => r.passed), entered),
      };
    };
    const subjects = new Map<string, q.SubjectMarks[]>();
    for (const r of rows) subjects.set(r.subject.toLowerCase(), [...(subjects.get(r.subject.toLowerCase()) ?? []), r]);
    return {
      schools: at.schools.map((s) => {
        const marks = summary(rows.filter((r) => r.schoolId === s.id));
        const result =
          marks.expected === 0 ? { key: "NONE", label: "No exam yet" }
          : marks.entered < marks.expected ? { key: "PENDING", label: "Marks pending" }
          : marks.published < marks.entered ? { key: "READY", label: "Not published" }
          : { key: "PUBLISHED", label: "Published" };
        return { id: s.id, name: s.name, yearId: s.year?.id ?? null, inPlan: s.modules.has("EXAMS"), ...marks, result };
      }),
      totals: summary(rows),
      subjects: [...subjects.values()]
        .map((list) => ({ name: list[0]!.subject, ...summary(list) }))
        .filter((s) => s.average !== null)
        .sort((a, b) => a.average! - b.average! || a.name.localeCompare(b.name)),
    };
  }

  async staff(user: AuthUser, query: ReportQuery) {
    const at = await this.setting(user, query);
    const [teachers, others, students] = await Promise.all([
      q.teachersBySchool(at.schools.map((s) => s.id)),
      q.otherStaffBySchool(at.organizationId),
      q.studentsBySchool(at.schools.flatMap((s) => (s.year ? [s.year.id] : []))),
    ]);
    const perTeacher = (s: number, t: number) => (t ? Math.round(s / t) : null);
    const schools = at.schools.map((s) => {
      const t = teachers.get(s.id) ?? 0;
      const n = students.get(s.id) ?? 0;
      return { id: s.id, name: s.name, yearId: s.year?.id ?? null, teachers: t, others: others.get(s.id) ?? 0, students: n, perTeacher: perTeacher(n, t) };
    });
    // People who work for the organization itself, only when looking at every school.
    const office = at.schoolId ? 0 : (others.get(null) ?? 0);
    const t = sum(schools, (s) => s.teachers);
    const n = sum(schools, (s) => s.students);
    return { schools, office, totals: { teachers: t, others: sum(schools, (s) => s.others) + office, students: n, perTeacher: perTeacher(n, t) } };
  }

  /** The plan in force, and which modules each school really has after its own changes. */
  async plan(user: AuthUser, query: ReportQuery) {
    const at = await this.setting(user, query);
    const [subscription, modules] = await Promise.all([
      prisma.organizationSubscription.findFirst({
        where: { organizationId: at.organizationId, status: "ACTIVE", expiresAt: { gte: new Date() } },
        orderBy: { createdAt: "desc" },
        select: { expiresAt: true, plan: { select: { planCode: true, planName: true } } },
      }),
      prisma.platformModule.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { moduleCode: true, moduleName: true } }),
    ]);
    return {
      plan: subscription && { code: subscription.plan.planCode, name: subscription.plan.planName, endsOn: isoDay(subscription.expiresAt) },
      modules: modules.map((m) => ({ code: m.moduleCode, name: m.moduleName })),
      schools: at.schools.map((s) => ({ id: s.id, name: s.name, modules: [...s.modules] })),
    };
  }

  async overview(user: AuthUser, query: ReportQuery) {
    const scope = await this.scope(user, query);
    // A school-bound account must never share the organization-wide cache entry.
    const name = scope.onlySchoolId ? "overview-school" : "overview";
    return cacheGetOrSet(
      cacheKeys.orgReport(scope.organizationId, name, scope.schoolId, query.year),
      CACHE_TTL.dashboard,
      () => this.buildOverview(scope, query.year),
    );
  }

  private async buildOverview(
    scope: { organizationId: number; schoolId: number | null; onlySchoolId: number | null },
    yearName?: string,
  ) {
    const today = schoolToday();
    const schools = await prisma.school.findMany({
      where: { organizationId: scope.organizationId, ...(scope.onlySchoolId ? { id: scope.onlySchoolId } : {}) },
      select: {
        id: true,
        schoolName: true,
        schoolCity: true,
        boardType: true,
        principalName: true,
        academicYears: {
          select: { id: true, schoolId: true, academicYear: true, startDate: true, endDate: true, status: true, isCurrent: true },
        },
      },
      orderBy: { schoolName: "asc" },
    });
    const schoolIds = schools.map((s) => s.id);
    const yearOf = new Map(schools.map((s) => [s.id, pickYear(s.academicYears, today, yearName)]));
    const picked = [...yearOf.values()].filter((y) => y !== null);
    const yearIds = picked.map((y) => y.id);
    const day = reportDay(today, picked.map((y) => y.endDate));
    const month = monthKey(day);

    const [modules, students, teachers, sections, attendance, feeRows, marks] = await Promise.all([
      resolveModulesForSchools(scope.organizationId, schoolIds),
      q.studentsBySchool(yearIds),
      q.teachersBySchool(schoolIds),
      q.sectionsBySchool(yearIds),
      q.latestAttendance(yearIds, day),
      q.feesByMonth(yearIds, day),
      q.marksBySchool(yearIds, day),
    ]);

    const rows = schools.map((s) => {
      const has = modules.get(s.id)!;
      const year = yearOf.get(s.id) ?? null;
      const a = attendance.get(s.id);
      const months = feeRows.filter((f) => f.schoolId === s.id);
      const thisMonth = months.find((f) => f.month === month);
      const m = marks.get(s.id);

      const attendanceRow = has.has("ATTENDANCE")
        ? {
            day: a ? isoDay(a.day) : null,
            isToday: a ? isoDay(a.day) === isoDay(today) : false,
            attended: a?.attended ?? 0,
            total: a?.total ?? 0,
            pct: a ? pct(a.attended, a.total) : null,
            sectionsMarked: a?.marked ?? 0,
            sectionsTotal: sections.get(s.id) ?? 0,
          }
        : null;
      const feesRow = has.has("FEES")
        ? {
            due: thisMonth?.dueSoFar ?? 0,
            collected: thisMonth?.collectedSoFar ?? 0,
            pct: thisMonth ? pct(thisMonth.collectedSoFar, thisMonth.dueSoFar) : null,
            outstanding: sum(months, (f) => f.due - f.collected),
            hasFees: months.length > 0,
          }
        : null;
      const marksRow = has.has("EXAMS")
        ? { expected: m?.expected ?? 0, entered: m?.entered ?? 0, pending: Math.max(0, (m?.expected ?? 0) - (m?.entered ?? 0)) }
        : null;
      const studentCount = students.get(s.id) ?? 0;

      return {
        id: s.id,
        name: s.schoolName,
        city: s.schoolCity,
        board: s.boardType,
        principal: s.principalName,
        year: year ? { id: year.id, name: year.academicYear } : null,
        students: studentCount,
        teachers: teachers.get(s.id) ?? 0,
        attendance: attendanceRow,
        fees: feesRow,
        marks: marksRow,
        status: schoolStatus({
          students: studentCount,
          attendancePct: attendanceRow?.pct ?? null,
          feesPct: feesRow?.pct ?? null,
          marksPending: marksRow?.pending ?? 0,
        }),
      };
    });

    const inScope = scope.schoolId ? rows.filter((r) => r.id === scope.schoolId) : rows;
    const inScopeIds = new Set(inScope.map((r) => r.id));

    // Schools can be a day apart. Only the latest day is added up, never a mix of days.
    const attendanceRows = inScope.flatMap((r) => (r.attendance ? [r.attendance] : []));
    const latestDay = attendanceRows.map((r) => r.day).filter((d) => d !== null).sort().at(-1) ?? null;
    const onLatest = attendanceRows.filter((r) => r.day !== null && r.day === latestDay);
    const feeSchools = inScope.flatMap((r) => (r.fees ? [r.fees] : []));
    const due = sum(feeSchools, (f) => f.due);
    const collected = sum(feeSchools, (f) => f.collected);

    const byMonth = new Map<string, { due: number; collected: number }>();
    for (const f of feeRows) {
      if (!inScopeIds.has(f.schoolId) || !modules.get(f.schoolId)!.has("FEES")) continue;
      const cur = byMonth.get(f.month) ?? { due: 0, collected: 0 };
      byMonth.set(f.month, { due: cur.due + f.due, collected: cur.collected + f.collected });
    }

    return {
      day: isoDay(day),
      today: isoDay(today),
      month: { key: month, name: monthName(month) },
      schools: rows,
      totals: {
        students: sum(inScope, (r) => r.students),
        teachers: sum(inScope, (r) => r.teachers),
        schools: inScope.length,
        attendance: attendanceRows.length
          ? {
              day: latestDay,
              isToday: latestDay === isoDay(today),
              pct: pct(sum(onLatest, (r) => r.attended), sum(onLatest, (r) => r.total)),
              sectionsMarked: sum(onLatest, (r) => r.sectionsMarked),
              sectionsTotal: sum(attendanceRows, (r) => r.sectionsTotal),
            }
          : null,
        fees: feeSchools.length
          ? { due, collected, pct: pct(collected, due), outstanding: sum(feeSchools, (f) => f.outstanding) }
          : null,
      },
      feeMonths: [...byMonth]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, v]) => ({ key, name: monthName(key), ...v })),
      attention: inScope.flatMap((r) => this.attention(r, monthName(month))).sort((a, b) => rank[a.tone] - rank[b.tone]),
    };
  }

  private attention(
    r: {
      id: number;
      name: string;
      year: { name: string } | null;
      students: number;
      attendance: { pct: number | null; day: string | null; isToday: boolean; attended: number; total: number } | null;
      fees: { pct: number | null; due: number; collected: number } | null;
      marks: { pending: number; expected: number; entered: number } | null;
    },
    month: string,
  ): Attention[] {
    const base = { schoolId: r.id, schoolName: r.name };
    if (r.students === 0) {
      return [
        {
          ...base,
          topic: "school",
          tone: "neutral",
          statusLabel: "Setup pending",
          title: r.year ? "No students added yet" : "No academic year yet",
          detail: r.year ? `Admit or import students for ${r.year.name}` : "Create the first academic year to start",
        },
      ];
    }
    const list: Attention[] = [];
    if (r.fees && isLowFees(r.fees.pct)) {
      list.push({
        ...base,
        topic: "fees",
        tone: "danger",
        statusLabel: "Needs attention",
        title: `Only ${r.fees.pct}% of ${month} fees collected`,
        detail: `${inr(r.fees.due - r.fees.collected)} still to collect`,
      });
    }
    if (r.attendance && isLowAttendance(r.attendance.pct)) {
      list.push({
        ...base,
        topic: "attendance",
        tone: "danger",
        statusLabel: "Needs attention",
        title: `Attendance is low at ${r.attendance.pct}%`,
        detail: `${plural(r.attendance.total - r.attendance.attended, "student")} not in school${r.attendance.isToday ? " today" : " on the last marked day"}`,
      });
    }
    if (r.marks && r.marks.pending > 0) {
      list.push({
        ...base,
        topic: "exams",
        tone: "warning",
        statusLabel: "Marks pending",
        title: `${plural(r.marks.pending, "mark")} not entered`,
        detail: `${r.marks.entered.toLocaleString("en-IN")} of ${r.marks.expected.toLocaleString("en-IN")} entered for exams already held`,
      });
    }
    return list;
  }
}

const rank = { danger: 0, warning: 1, neutral: 2 } as const;

export const orgReportsService = new OrgReportsService();
