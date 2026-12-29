/**
 * Test data for the organization portal, on a LOCAL database only:
 *   four-schools   one healthy, one behind on fees, one without exams in its plan, one missing marks
 *   one-school     a single healthy school
 *   new-school     one school with an academic year but no students
 *   no-schools     nothing yet
 *
 *   DATABASE_URL=postgresql://postgres:test@127.0.0.1:5434/erplms_test npx tsx prisma/seed-org-test.ts
 *
 * Sign in as owner@<name>.test with the password below. Run prisma/seed.ts first.
 */
import { prisma } from "../src/infrastructure/prisma/prisma.client";
import { config } from "../src/config";
import { hashPassword } from "../src/common/password";
import { schoolScopeKey, seedOrganizationRoles } from "../src/common/rbac";
import { activateOrgPlan } from "../src/common/entitlements";
import { schoolsService } from "../src/modules/schools/schools.service";
import { addDays, schoolToday } from "../src/modules/org-reports/report-dates";
import type { AuthUser } from "../src/types/express";

const PASSWORD = "OrgTest@2026";
const host = new URL(config.databaseUrl).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  throw new Error("seed-org-test writes made-up data and only runs on a local database.");
}

let n = 7;
const rnd = () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const today = schoolToday();
const startYear = today.getUTCMonth() >= 3 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
const yearName = `${startYear}-${String(startYear + 1).slice(2)}`;
const CLASSES = ["Nursery", "Class 2", "Class 4", "Class 6", "Class 8", "Class 9", "Class 11"];
const FIRST = ["Aarav", "Diya", "Kabir", "Meera", "Rohan", "Sana", "Farhan", "Isha"];
const LAST = ["Sharma", "Khan", "Patel", "Das", "Nair", "Singh"];

type Plan = { name: string; code: string; city: string; board: string; perSection: number; present: number; paid: number; marks: number; unmarked?: number; exams?: boolean; empty?: boolean };

async function owner(slug: string, name: string): Promise<AuthUser> {
  const organization = await prisma.organization.create({ data: { name, displayName: name, slug } });
  const roles = await seedOrganizationRoles(prisma, organization.id);
  const user = await prisma.user.create({
    data: {
      emailId: `owner@${slug}.test`,
      password: await hashPassword(PASSWORD),
      isVerified: true,
      organizationId: organization.id,
      roles: { create: { roleId: roles.ORG_OWNER!.id } },
      memberships: { create: { organizationId: organization.id, membershipType: "OWNER" } },
      schoolCreatorProfile: { create: { firstName: "Asha", lastName: "Menon", phoneNumber: "9800000000", designation: "Trustee", address: "1 MG Road", city: "Pune", state: "MH", zipCode: "411001", country: "India" } },
    },
  });
  const plan = await prisma.plan.findUniqueOrThrow({ where: { planCode: "ENTERPRISE" } });
  await activateOrgPlan({ organizationId: organization.id, planId: plan.id });
  return { id: user.id, emailId: user.emailId, accessLevel: "ORGANIZATION", organizationId: organization.id, schoolId: null, academicYearId: null, roleCodes: ["ORG_OWNER"], permissions: [], isSuperAdmin: false, membershipType: "OWNER", memberSchoolId: null };
}

async function school(actor: AuthUser, p: Plan) {
  const s = await schoolsService.create(actor, { schoolName: p.name, schoolCode: p.code, schoolCity: p.city, boardType: p.board, principalName: "R. Iyer" });
  const year = await prisma.academicYear.create({
    data: { schoolId: s.id, academicYear: yearName, academicYearCode: `AY${startYear}`, startDate: new Date(Date.UTC(startYear, 3, 1)), endDate: new Date(Date.UTC(startYear + 1, 2, 31)), status: "ACTIVE", isCurrent: true },
  });
  if (p.exams === false) {
    const mod = await prisma.platformModule.findUniqueOrThrow({ where: { moduleCode: "EXAMS" } });
    await prisma.schoolModuleOverride.create({ data: { schoolId: s.id, moduleId: mod.id, enabled: false } });
  }
  if (p.empty) return;

  const hash = await hashPassword(PASSWORD);
  const teacherRole = await prisma.role.findUniqueOrThrow({ where: { scopeKey: schoolScopeKey(s.id, "TEACHER") } });
  for (let i = 0; i < 9; i++) {
    const email = `teacher${i + 1}.${p.code.toLowerCase()}@school.test`;
    const contact = { firstName: FIRST[i % 8]!, lastName: LAST[i % 6]!, email, phoneNumber: "9800000001", designation: "Teacher", address: "-", city: p.city, state: "-", zipCode: "-", country: "India", schoolId: s.id };
    await prisma.user.create({ data: { emailId: email, password: hash, isVerified: true, organizationId: actor.organizationId, schoolId: s.id, roles: { create: { roleId: teacherRole.id } }, teacher: { create: contact } } });
  }

  const enrollments: Array<{ id: number; classId: number; sectionId: number }> = [];
  for (const [ci, className] of CLASSES.entries()) {
    const cls = await prisma.class.create({ data: { schoolId: s.id, className, classCode: `C${ci}` } });
    for (const sec of ["A", "B"]) {
      const section = await prisma.section.create({ data: { classId: cls.id, sectionName: sec, sectionCode: sec } });
      const blank = { email: "", phoneNumber: "", address: "", city: "", state: "", zipCode: "", country: "", fatherName: "", motherName: "", guardianName: "", guardianPhoneNumber: "", guardianEmail: "", guardianAddress: "", guardianCity: "", guardianState: "", guardianZipCode: "", guardianCountry: "" };
      const students = await prisma.student.createManyAndReturn({ data: Array.from({ length: p.perSection }, (_, i) => ({ ...blank, schoolId: s.id, firstName: FIRST[i % 8]!, lastName: LAST[i % 6]!, gender: i % 2 ? "Female" : "Male", dateOfBirth: new Date(Date.UTC(2014, 1, 1)) })), select: { id: true } });
      const rows = await prisma.studentEnrollment.createManyAndReturn({
        data: students.map((st) => ({ schoolId: s.id, studentId: st.id, academicYearId: year.id, classId: cls.id, sectionId: section.id, rollNumber: `R${st.id}`, admissionDate: new Date(Date.UTC(startYear, 3, 1)) })),
        select: { id: true, classId: true, sectionId: true },
      });
      enrollments.push(...rows);
    }
    const structure = await prisma.classFeeStructure.create({ data: { schoolId: s.id, academicYearId: year.id, classId: cls.id, lines: { create: { feeLineType: "TUITION", amount: 2500, frequency: "MONTHLY" } } }, include: { lines: true } });
    const mine = enrollments.filter((e) => e.classId === cls.id);
    await prisma.feeDue.createMany({
      data: mine.flatMap((e) => Array.from({ length: 12 }, (_, m) => {
        const dueDate = new Date(Date.UTC(startYear, 3 + m, 10));
        const age = (today.getUTCFullYear() - dueDate.getUTCFullYear()) * 12 + today.getUTCMonth() - dueDate.getUTCMonth();
        const paid = age >= 0 && rnd() < (age === 0 ? p.paid : Math.min(0.99, p.paid + 0.12 * age));
        return { schoolId: s.id, studentEnrollmentId: e.id, classFeeLineId: structure.lines[0]!.id, feeLineType: "TUITION" as const, periodKey: dueDate.toISOString().slice(0, 7), dueDate, amountDue: 2500, amountPaid: paid ? 2500 : 0, status: paid ? ("PAID" as const) : ("PENDING" as const) };
      })),
    });
    const exam = await prisma.exam.create({ data: { schoolId: s.id, academicYearId: year.id, classId: cls.id, examName: "Half yearly", examCode: `HY${ci}`, examDate: addDays(today, -20), examTime: addDays(today, -20), examStatus: "PUBLISHED", examPapers: { create: ["English", "Maths"].map((paper) => ({ paperName: paper, paperCode: paper, paperDate: addDays(today, -20), paperTime: addDays(today, -20), startTime: addDays(today, -20), endTime: addDays(today, -20), paperDuration: 90, totalMarks: 100, passingMarks: 33, paperStatus: "PUBLISHED" as const })) } }, include: { examPapers: true } });
    for (const paper of exam.examPapers) {
      const subs = await prisma.examSubmission.createManyAndReturn({ data: mine.filter(() => rnd() < p.marks).map((e) => ({ schoolId: s.id, studentEnrollmentId: e.id, examPaperId: paper.id, examId: exam.id, status: "GRADED" as const })), select: { id: true } });
      await prisma.examResult.createMany({ data: subs.map((x) => { const mark = 25 + Math.round(rnd() * 70); return { schoolId: s.id, submissionId: x.id, obtainedMarks: mark, totalMarks: 100, percentage: mark, resultStatus: "GRADED" as const }; }) });
    }
  }

  const sections = [...new Set(enrollments.map((e) => e.sectionId))];
  for (let back = 0; back < 9; back++) {
    const day = addDays(today, -back);
    if (day.getUTCDay() === 0) continue;
    const marked = back === 0 ? sections.slice(p.unmarked ?? 0) : sections;
    const sessions = await prisma.attendanceSession.createManyAndReturn({ data: marked.map((sectionId) => ({ schoolId: s.id, academicYearId: year.id, classId: enrollments.find((e) => e.sectionId === sectionId)!.classId, sectionId, attendanceDate: day, status: "PUBLISHED" as const })), select: { id: true, sectionId: true } });
    await prisma.attendanceRow.createMany({
      data: sessions.flatMap((x) => enrollments.filter((e) => e.sectionId === x.sectionId).map((e) => {
        const r = rnd();
        return { attendanceSessionId: x.id, studentEnrollmentId: e.id, status: r < p.present - 0.03 ? ("PRESENT" as const) : r < p.present ? ("TARDY" as const) : r < p.present + (1 - p.present) * 0.7 ? ("ABSENT" as const) : ("LEAVE" as const) };
      })),
    });
  }
}

async function main() {
  if (await prisma.organization.count()) throw new Error("Organizations already exist. Reset the local database first.");
  const four = await owner("four-schools", "Shanti Education Trust");
  await school(four, { name: "Sunrise Public School", code: "SUN01", city: "Pune", board: "CBSE", perSection: 22, present: 0.95, paid: 0.82, marks: 1 });
  await school(four, { name: "Greenfield Senior Secondary School", code: "GRN01", city: "Nashik", board: "CBSE", perSection: 18, present: 0.79, paid: 0.41, marks: 1, unmarked: 3 });
  await school(four, { name: "Little Flower School", code: "LIT01", city: "Satara", board: "State board", perSection: 12, present: 0.93, paid: 0.74, marks: 1, exams: false });
  await school(four, { name: "Vidya Mandir", code: "VID01", city: "Kolhapur", board: "ICSE", perSection: 15, present: 0.94, paid: 0.69, marks: 0.88, unmarked: 1 });
  await school(await owner("one-school", "Saraswati Trust"), { name: "Saraswati Vidyalaya", code: "SAR01", city: "Indore", board: "CBSE", perSection: 20, present: 0.94, paid: 0.77, marks: 1 });
  await school(await owner("new-school", "Udaan Foundation"), { name: "Udaan Academy", code: "UDA01", city: "Jaipur", board: "CBSE", perSection: 0, present: 0, paid: 0, marks: 0, empty: true });
  await owner("no-schools", "Prarambh Trust");
  console.log("Organization test data ready.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
