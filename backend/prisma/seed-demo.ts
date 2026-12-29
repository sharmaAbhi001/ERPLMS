/**
 * Demo school seed: a complete Nursery → Class 12 school for manual and automated testing.
 *
 *   npx tsx prisma/seed-demo.ts                         # add demo data to school 1
 *   npx tsx prisma/seed-demo.ts --wipe --confirm=1      # first DELETE all of school 1's data
 *   npx tsx prisma/seed-demo.ts --school=3 --wipe --confirm=3
 *   npx tsx prisma/seed-demo.ts --resume=hr                # redo only HR + payroll + DEMO_ACCOUNTS.md
 *
 * --wipe deletes every student, parent, teacher, staff login, class, subject, timetable, attendance,
 * exam, fee, notice, LMS, library, HR and payroll record of the school. It keeps the organisation,
 * the school record, academic years and terms, org owners/admins and the Super Admin.
 * --confirm must repeat the school id, so a wipe can't happen by accident.
 *
 * Bulk records go in with batched inserts; fees and payroll go through the app's own services so
 * dues, allocations and payslips are exactly what the app would compute. Every login uses PASSWORD.
 * Writes DEMO_ACCOUNTS.md (repo root) with every login, from what is actually in the database.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { prisma } from "../src/infrastructure/prisma/prisma.client";
import { hashPassword } from "../src/common/password";
import { schoolScopeKey } from "../src/common/rbac";
import { feesService } from "../src/modules/fees/fees.service";
import { buildItems } from "../src/modules/hr/hr.routes";
import type { AuthUser } from "../src/types/express";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}`))?.split("=")[1] ?? (process.argv.includes(`--${name}`) ? "true" : undefined);
const SCHOOL = Number(arg("school") ?? 1);
const WIPE = arg("wipe") === "true";
const PASSWORD = "QaDemo@2026";
const DOMAIN = "test.local";
const DOC = path.resolve(__dirname, "../../DEMO_ACCOUNTS.md");

// ------------------------------------------------------------------ deterministic randomness
let seed = 20261227;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const t0 = Date.now();
const log = (s: string) => console.log(`[${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s] ${s}`);
async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<unknown>) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const day = (d: string) => new Date(`${d}T00:00:00.000Z`);

// ------------------------------------------------------------------ the school plan
const BOYS = ["Aarav", "Vivaan", "Aditya", "Arjun", "Reyansh", "Sai", "Krishna", "Ishaan", "Shaurya", "Atharv", "Ayaan", "Dhruv", "Kabir", "Ritvik", "Aryan", "Harsh", "Yash", "Rohan", "Anmol", "Pranav", "Dev", "Utkarsh", "Kartik", "Nikhil", "Om", "Lakshya", "Parth", "Rudra", "Tanmay", "Vedant"];
const GIRLS = ["Saanvi", "Aadhya", "Ananya", "Diya", "Pari", "Myra", "Anika", "Navya", "Ira", "Kiara", "Riya", "Sara", "Avni", "Khushi", "Prisha", "Ishita", "Tanvi", "Muskan", "Shreya", "Nandini", "Kavya", "Siya", "Aaradhya", "Vanshika", "Palak", "Sneha", "Radhika", "Mahi", "Jiya", "Aditi"];
const SURNAMES = ["Sharma", "Verma", "Gupta", "Singh", "Yadav", "Mishra", "Tiwari", "Pandey", "Srivastava", "Shukla", "Chauhan", "Agarwal", "Maurya", "Dubey", "Tripathi", "Jaiswal", "Patel", "Kushwaha", "Rai", "Saxena", "Khan", "Ansari", "Nishad", "Gond", "Bharti"];
const DADS = ["Rakesh", "Sunil", "Anil", "Manoj", "Rajesh", "Sanjay", "Vinod", "Ashok", "Pramod", "Dinesh", "Mukesh", "Ajay", "Santosh", "Ramesh", "Alok", "Pankaj", "Arvind", "Naveen"];
const MOMS = ["Sunita", "Anita", "Rekha", "Poonam", "Kiran", "Seema", "Neha", "Pooja", "Mamta", "Suman", "Rashmi", "Priyanka", "Shalini", "Archana"];

type Band = "PRE" | "PRI" | "MID" | "SEC" | "SNR";
type ClassPlan = { name: string; code: string; band: Band; age: number; sections: Array<{ name: string; code: string }> };
const CLASSES: ClassPlan[] = [
  { name: "Nursery", code: "NUR", band: "PRE", age: 3, sections: [{ name: "Nursery A", code: "NURA" }] },
  { name: "LKG", code: "LKG", band: "PRE", age: 4, sections: [{ name: "LKG A", code: "LKGA" }, { name: "LKG B", code: "LKGB" }] },
  { name: "UKG", code: "UKG", band: "PRE", age: 5, sections: [{ name: "UKG A", code: "UKGA" }] },
  { name: "Class 1", code: "C1", band: "PRI", age: 6, sections: [{ name: "1A", code: "C1A" }, { name: "1B", code: "C1B" }] },
  { name: "Class 2", code: "C2", band: "PRI", age: 7, sections: [{ name: "2A", code: "C2A" }] },
  { name: "Class 3", code: "C3", band: "PRI", age: 8, sections: [{ name: "3A", code: "C3A" }] },
  { name: "Class 4", code: "C4", band: "PRI", age: 9, sections: [{ name: "4A", code: "C4A" }] },
  { name: "Class 5", code: "C5", band: "PRI", age: 10, sections: [{ name: "5A", code: "C5A" }] },
  { name: "Class 6", code: "C6", band: "MID", age: 11, sections: [{ name: "6A", code: "C6A" }] },
  { name: "Class 7", code: "C7", band: "MID", age: 12, sections: [{ name: "7A", code: "C7A" }, { name: "7B", code: "C7B" }] },
  { name: "Class 8", code: "C8", band: "MID", age: 13, sections: [{ name: "8A", code: "C8A" }] },
  { name: "Class 9", code: "C9", band: "SEC", age: 14, sections: [{ name: "9A", code: "C9A" }] },
  { name: "Class 10", code: "C10", band: "SEC", age: 15, sections: [{ name: "10A", code: "C10A" }, { name: "10B", code: "C10B" }] },
  { name: "Class 11 (Science)", code: "C11", band: "SNR", age: 16, sections: [{ name: "11A", code: "C11A" }] },
  { name: "Class 12 (Science)", code: "C12", band: "SNR", age: 17, sections: [{ name: "12A", code: "C12A" }, { name: "12B", code: "C12B" }] },
];
const STUDENTS_PER_CLASS = 20;

const SUBJECTS: Array<[string, string]> = [
  ["Mathematics", "MATH"], ["Science", "SCI"], ["English", "ENG"], ["Hindi", "HIN"], ["Social Science", "SST"],
  ["Environmental Studies", "EVS"], ["Computer Science", "CS"], ["Art & Craft", "ART"], ["Sanskrit", "SKT"],
  ["Physics", "PHY"], ["Chemistry", "CHE"], ["Biology", "BIO"], ["Physical Education", "PE"],
];
// weekly periods per subject: 6 days x 6 periods = 36
const LOAD: Record<Band, Record<string, number>> = {
  PRE: { ENG: 8, HIN: 8, MATH: 8, EVS: 6, ART: 6 },
  PRI: { ENG: 7, HIN: 7, MATH: 8, EVS: 6, CS: 3, ART: 3, PE: 2 },
  MID: { ENG: 6, HIN: 5, MATH: 7, SCI: 6, SST: 5, SKT: 3, CS: 2, PE: 2 },
  SEC: { ENG: 6, HIN: 5, MATH: 7, SCI: 7, SST: 6, CS: 3, PE: 2 },
  SNR: { ENG: 5, HIN: 3, PHY: 7, CHE: 7, MATH: 7, BIO: 5, PE: 2 },
};
// monthly tuition, annual charges, exam fee
const FEES: Record<Band, [number, number, number]> = { PRE: [1500, 5000, 1500], PRI: [1800, 6000, 2000], MID: [2200, 7000, 2500], SEC: [2600, 8000, 3000], SNR: [3000, 9000, 3500] };

type Person = { fn: string; ln: string; des: string; email: string; role: string; basic: number; special: number };
const STAFF: Person[] = [
  { fn: "Asha", ln: "Verma", des: "Principal", email: `principal@${DOMAIN}`, role: "SCHOOL_ADMIN", basic: 52000, special: 7000 },
  { fn: "Rajendra", ln: "Prasad", des: "Vice Principal", email: `viceprincipal@${DOMAIN}`, role: "SCHOOL_ADMIN", basic: 45000, special: 5000 },
  { fn: "Rohit", ln: "Mehra", des: "Academic Coordinator", email: `coordinator@${DOMAIN}`, role: "ACADEMIC_COORDINATOR", basic: 38000, special: 3000 },
  { fn: "Neha", ln: "Kapoor", des: "Accountant", email: `accountant@${DOMAIN}`, role: "ACCOUNTANT", basic: 26000, special: 1500 },
  { fn: "Mohit", ln: "Jain", des: "Assistant Accountant", email: `accountant2@${DOMAIN}`, role: "ACCOUNTANT", basic: 20000, special: 1000 },
  { fn: "Suresh", ln: "Yadav", des: "Office Assistant", email: `office@${DOMAIN}`, role: "STAFF", basic: 14000, special: 800 },
  { fn: "Savita", ln: "Kumari", des: "Librarian", email: `librarian@${DOMAIN}`, role: "LIBRARIAN", basic: 18000, special: 1000 },
  { fn: "Pinky", ln: "Arora", des: "Receptionist", email: `reception@${DOMAIN}`, role: "RECEPTIONIST", basic: 14000, special: 800 },
  { fn: "Anita", ln: "Desai", des: "HR Manager", email: `hr@${DOMAIN}`, role: "HR_MANAGER", basic: 30000, special: 2000 },
  { fn: "Harish", ln: "Kumar", des: "Lab Assistant", email: `labassistant@${DOMAIN}`, role: "STAFF", basic: 16000, special: 800 },
  { fn: "Ram", ln: "Lal", des: "Peon", email: `peon@${DOMAIN}`, role: "STAFF", basic: 11000, special: 500 },
  { fn: "Bhola", ln: "Nath", des: "Security Guard", email: `guard@${DOMAIN}`, role: "STAFF", basic: 11000, special: 500 },
];
type TDef = { fn: string; ln: string; des: string; subjects: string[]; basic: number };
const TEACHERS: TDef[] = [
  // homeroom teachers: teach (almost) everything in their own section
  ...[["Rekha", "Srivastava"], ["Shalini", "Gupta"], ["Nisha", "Tiwari"], ["Geeta", "Pandey"]].map(([fn, ln]) => ({ fn, ln, des: "PRT – Pre-primary", subjects: ["PRE"], basic: 22000 })),
  ...[["Usha", "Mishra"], ["Mamta", "Yadav"], ["Seema", "Shukla"], ["Archana", "Dubey"], ["Kiran", "Chauhan"], ["Preeti", "Saxena"]].map(([fn, ln]) => ({ fn, ln, des: "PRT – Primary", subjects: ["PRI"], basic: 25000 })),
  // subject teachers
  { fn: "Priya", ln: "Sharma", des: "TGT Mathematics", subjects: ["MATH"], basic: 32000 },
  { fn: "Vikas", ln: "Agarwal", des: "PGT Mathematics", subjects: ["MATH"], basic: 38000 },
  { fn: "Deepak", ln: "Chauhan", des: "TGT Mathematics", subjects: ["MATH"], basic: 30000 },
  { fn: "Arjun", ln: "Singh", des: "TGT English", subjects: ["ENG"], basic: 30000 },
  { fn: "Kavita", ln: "Nair", des: "TGT English", subjects: ["ENG"], basic: 30000 },
  { fn: "Rahul", ln: "Joshi", des: "PGT English", subjects: ["ENG"], basic: 36000 },
  { fn: "Sunita", ln: "Mishra", des: "TGT Hindi", subjects: ["HIN"], basic: 30000 },
  { fn: "Ramesh", ln: "Tiwari", des: "PGT Hindi", subjects: ["HIN"], basic: 35000 },
  { fn: "Anjali", ln: "Srivastava", des: "TGT Science", subjects: ["SCI"], basic: 31000 },
  { fn: "Manoj", ln: "Pandey", des: "TGT Science", subjects: ["SCI"], basic: 30000 },
  { fn: "Pooja", ln: "Saxena", des: "TGT Social Science", subjects: ["SST"], basic: 30000 },
  { fn: "Alok", ln: "Dubey", des: "TGT Social Science", subjects: ["SST"], basic: 30000 },
  { fn: "Shashi", ln: "Shukla", des: "TGT Sanskrit", subjects: ["SKT"], basic: 28000 },
  { fn: "Nikhil", ln: "Verma", des: "Computer Teacher", subjects: ["CS"], basic: 26000 },
  { fn: "Sneha", ln: "Rawat", des: "Computer Teacher", subjects: ["CS"], basic: 25000 },
  { fn: "Ravi", ln: "Yadav", des: "PET (Sports)", subjects: ["PE"], basic: 24000 },
  { fn: "Meera", ln: "Kulkarni", des: "Art Teacher", subjects: ["ART"], basic: 22000 },
  { fn: "Sanjay", ln: "Rathore", des: "PGT Physics", subjects: ["PHY"], basic: 38000 },
  { fn: "Neelam", ln: "Bhatt", des: "PGT Chemistry", subjects: ["CHE"], basic: 38000 },
  { fn: "Farah", ln: "Siddiqui", des: "PGT Biology", subjects: ["BIO"], basic: 37000 },
];
const tName = (t: { fn: string; ln: string }) => `${t.fn} ${t.ln}`;
const tEmail = (t: { fn: string; ln: string }) => `${t.fn}.${t.ln}@${DOMAIN}`.toLowerCase();
// homeroom teachers of the subject-taught sections
const CLASS_TEACHER: Record<string, string> = {
  C6A: "Kavita Nair", C7A: "Priya Sharma", C7B: "Arjun Singh", C8A: "Sunita Mishra", C9A: "Vikas Agarwal",
  C10A: "Anjali Srivastava", C10B: "Pooja Saxena", C11A: "Sanjay Rathore", C12A: "Neelam Bhatt", C12B: "Rahul Joshi",
};
const BOOKS: Array<[string, string, string, string, number, string]> = [
  ["Wings of Fire", "A. P. J. Abdul Kalam", "Biography", "B-12", 3, "English"], ["The Story of My Experiments with Truth", "M. K. Gandhi", "Biography", "B-14", 2, "English"],
  ["Malgudi Days", "R. K. Narayan", "Fiction", "F-03", 3, "English"], ["Panchatantra Tales", "Vishnu Sharma", "Children", "C-01", 4, "English"],
  ["Godan", "Munshi Premchand", "Hindi Literature", "H-02", 2, "Hindi"], ["Madhushala", "Harivansh Rai Bachchan", "Hindi Literature", "H-04", 2, "Hindi"],
  ["NCERT Mathematics Class 10", "NCERT", "Textbook", "T-10", 6, "English"], ["NCERT Science Class 10", "NCERT", "Textbook", "T-10", 6, "English"],
  ["NCERT Physics Part 1 Class 12", "NCERT", "Textbook", "T-12", 5, "English"], ["Concepts of Physics Vol 1", "H. C. Verma", "Reference", "R-05", 3, "English"],
  ["Oxford Student Atlas", "Oxford", "Reference", "R-01", 2, "English"], ["The Jungle Book", "Rudyard Kipling", "Children", "C-04", 3, "English"],
  ["Ruskin Bond Children's Omnibus", "Ruskin Bond", "Children", "C-06", 3, "English"], ["India After Gandhi", "Ramachandra Guha", "History", "HI-01", 1, "English"],
  ["Lucent's General Knowledge", "Lucent", "Reference", "R-08", 4, "English"],
];

// ------------------------------------------------------------------ wipe
async function wipe(schoolId: number) {
  log(`WIPE school ${schoolId}`);
  const keepUsers = (await prisma.user.findMany({
    where: { OR: [{ roles: { some: { role: { roleCode: { in: ["SUPER_ADMIN", "ORG_OWNER", "ORG_ADMIN"] } } } } }, { memberships: { some: { membershipType: "OWNER" } } }] },
    select: { id: true },
  })).map((u) => u.id);
  const steps: Array<[string, () => Promise<{ count: number }>]> = [
    ["exam paper options", () => prisma.examPaperQuestionOption.deleteMany({ where: { examPaperQuestion: { examPaper: { exam: { schoolId } } } } })],
    ["exam paper questions", () => prisma.examPaperQuestion.deleteMany({ where: { examPaper: { exam: { schoolId } } } })],
    ["notices", () => prisma.notice.deleteMany({ where: { schoolId } })],
    ["import jobs", () => prisma.importJob.deleteMany({ where: { schoolId } })],
    ["payroll runs", () => prisma.payrollRun.deleteMany({ where: { schoolId } })],
    ["HR employees", () => prisma.hrEmployee.deleteMany({ where: { schoolId } })],
    ["LMS courses", () => prisma.lmsCourse.deleteMany({ where: { schoolId } })],
    ["library items", () => prisma.libraryItem.deleteMany({ where: { schoolId } })],
    ["library copies", () => prisma.libraryCopy.deleteMany({ where: { schoolId } })],
    ["hostel", () => prisma.hostelBuilding.deleteMany({ where: { schoolId } })],
    ["transport routes", () => prisma.transportRoute.deleteMany({ where: { schoolId } })],
    ["transport vehicles", () => prisma.transportVehicle.deleteMany({ where: { schoolId } })],
    ["fee invoices", () => prisma.feeInvoice.deleteMany({ where: { schoolId } })],
    ["fee structures (legacy)", () => prisma.feeStructure.deleteMany({ where: { schoolId } })],
    ["fee categories", () => prisma.feeCategory.deleteMany({ where: { schoolId } })],
    ["exams", () => prisma.exam.deleteMany({ where: { schoolId } })],
    ["board results", () => prisma.boardResult.deleteMany({ where: { schoolId } })],
    ["attendance", () => prisma.attendanceSession.deleteMany({ where: { schoolId } })],
    ["timetables", () => prisma.timetable.deleteMany({ where: { schoolId } })],
    ["students (+ enrollments, fees, results…)", () => prisma.student.deleteMany({ where: { schoolId } })],
    ["classes (+ sections, assignments, fee plans)", () => prisma.class.deleteMany({ where: { schoolId } })],
    ["subjects", () => prisma.subject.deleteMany({ where: { schoolId } })],
    ["periods", () => prisma.period.deleteMany({ where: { schoolId } })],
    ["teachers", () => prisma.teacher.deleteMany({ where: { schoolId } })],
    ["staff", () => prisma.staff.deleteMany({ where: { schoolId } })],
    ["parents", () => prisma.parent.deleteMany({ where: { schoolId } })],
    ["notifications", () => prisma.appNotification.deleteMany({ where: { schoolId } })],
    ["school logins", () => prisma.user.deleteMany({ where: { schoolId, id: { notIn: keepUsers } } })],
  ];
  for (const [name, fn] of steps) {
    const r = await fn();
    if (r.count) log(`   - ${name}: ${r.count}`);
  }
}

// ------------------------------------------------------------------ main
async function main() {
  const school = await prisma.school.findUniqueOrThrow({ where: { id: SCHOOL } });
  const year = (await prisma.academicYear.findFirst({ where: { schoolId: SCHOOL, isCurrent: true } }))
    ?? (await prisma.academicYear.findFirstOrThrow({ where: { schoolId: SCHOOL }, orderBy: { startDate: "desc" } }));
  const term = await prisma.term.findFirst({ where: { academicYearId: year.id }, orderBy: { startDate: "asc" } });
  const Y = year.id;
  const ORG = school.organizationId;
  log(`school ${SCHOOL} "${school.schoolName}", year ${year.academicYear} (id ${Y})`);

  if (arg("resume") === "hr") {
    // finish a run that stopped during HR / payroll: redo just that part and the accounts file
    await prisma.payrollRun.deleteMany({ where: { schoolId: SCHOOL } });
    await prisma.hrEmployee.deleteMany({ where: { schoolId: SCHOOL } });
    const users = new Map((await prisma.user.findMany({ where: { schoolId: SCHOOL, emailId: { endsWith: `@${DOMAIN}` } }, select: { id: true, emailId: true } })).map((u) => [u.emailId, u.id]));
    await seedHr((email) => users.get(email)!);
    await writeDoc(SCHOOL, Y, year.academicYear, school.schoolName);
    log("resume done");
    return;
  }

  if (WIPE) {
    if (Number(arg("confirm")) !== SCHOOL) throw new Error(`--wipe needs --confirm=${SCHOOL}`);
    await wipe(SCHOOL);
  } else if (await prisma.student.count({ where: { schoolId: SCHOOL } })) {
    throw new Error("This school already has students. Run with --wipe --confirm=<schoolId> to start clean.");
  }

  const roleId = async (code: string) => (await prisma.role.findUniqueOrThrow({ where: { scopeKey: schoolScopeKey(SCHOOL, code) } })).id;
  const ROLE: Record<string, number> = {};
  for (const c of ["SCHOOL_ADMIN", "ACADEMIC_COORDINATOR", "ACCOUNTANT", "HR_MANAGER", "RECEPTIONIST", "LIBRARIAN", "STAFF", "TEACHER", "STUDENT", "PARENT"]) ROLE[c] = await roleId(c);
  const hash = await hashPassword(PASSWORD);
  const addr = { address: "Civil Lines", city: school.schoolCity || "Gorakhpur", state: school.schoolState || "Uttar Pradesh", zipCode: school.schoolZipCode || "273001", country: "India" };

  /** create logins in one go and return emailId -> userId */
  async function makeUsers(emails: string[], role: string, member: boolean) {
    const rows = await prisma.user.createManyAndReturn({
      data: emails.map((e) => ({ emailId: e, password: hash, isVerified: true, isActive: true, organizationId: ORG, schoolId: SCHOOL })),
      select: { id: true, emailId: true },
    });
    const id = new Map(rows.map((r) => [r.emailId, r.id]));
    await prisma.userRole.createMany({ data: rows.map((r) => ({ userId: r.id, roleId: ROLE[role] })) });
    if (member) await prisma.organizationMember.createMany({ data: rows.map((r) => ({ organizationId: ORG, userId: r.id, membershipType: "STAFF" as const, schoolId: SCHOOL })) });
    return id;
  }

  // ---- staff
  log("staff and teachers");
  const staffUser = new Map<string, number>();
  for (const role of [...new Set(STAFF.map((s) => s.role))]) {
    const m = await makeUsers(STAFF.filter((s) => s.role === role).map((s) => s.email), role, true);
    for (const [k, v] of m) staffUser.set(k, v);
  }
  await prisma.staff.createMany({ data: STAFF.map((s, i) => ({ userId: staffUser.get(s.email)!, schoolId: SCHOOL, firstName: s.fn, lastName: s.ln, email: s.email, phoneNumber: `98000${String(10001 + i)}`, designation: s.des, ...addr })) });
  const teacherUser = await makeUsers(TEACHERS.map(tEmail), "TEACHER", true);
  const teacherRows = await prisma.teacher.createManyAndReturn({
    data: TEACHERS.map((t, i) => ({ userId: teacherUser.get(tEmail(t))!, schoolId: SCHOOL, firstName: t.fn, lastName: t.ln, email: tEmail(t), phoneNumber: `97100${String(20001 + i)}`, designation: t.des, ...addr })),
    select: { id: true, firstName: true, lastName: true, userId: true },
  });
  const TID = new Map(teacherRows.map((t) => [`${t.firstName} ${t.lastName}`, t.id]));
  const principalId = staffUser.get(`principal@${DOMAIN}`)!;
  const accountantId = staffUser.get(`accountant@${DOMAIN}`)!;

  // ---- academics
  log("classes, sections, subjects, periods");
  const subjects = await prisma.subject.createManyAndReturn({ data: SUBJECTS.map(([n, c]) => ({ schoolId: SCHOOL, subjectName: n, subjectCode: c })), select: { id: true, subjectCode: true, subjectName: true } });
  const SID = new Map(subjects.map((s) => [s.subjectCode, s.id]));
  const classRows = await prisma.class.createManyAndReturn({ data: CLASSES.map((c) => ({ schoolId: SCHOOL, className: c.name, classCode: c.code, classDescription: `${c.name} – ${school.boardType ?? "State"} board` })), select: { id: true, classCode: true } });
  const CID = new Map(classRows.map((c) => [c.classCode, c.id]));
  const sectionRows = await prisma.section.createManyAndReturn({ data: CLASSES.flatMap((c) => c.sections.map((s) => ({ classId: CID.get(c.code)!, sectionName: s.name, sectionCode: s.code }))), select: { id: true, sectionCode: true, classId: true } });
  type Sec = { plan: ClassPlan; classId: number; sectionId: number; code: string; name: string };
  const SECTIONS: Sec[] = CLASSES.flatMap((c) => c.sections.map((s) => ({ plan: c, classId: CID.get(c.code)!, sectionId: sectionRows.find((r) => r.sectionCode === s.code && r.classId === CID.get(c.code))!.id, code: s.code, name: s.name })));
  const BELL: Array<[number, number, number, number]> = [[8, 30, 9, 10], [9, 10, 9, 50], [9, 50, 10, 30], [10, 50, 11, 30], [11, 30, 12, 10], [12, 10, 12, 50]];
  const ist = (h: number, m: number) => new Date(Date.UTC(2026, 0, 1, h, m) - 330 * 60000);
  const periods = await prisma.period.createManyAndReturn({ data: BELL.map(([h1, m1, h2, m2], i) => ({ schoolId: SCHOOL, periodName: `Period ${i + 1}`, periodNumber: i + 1, startTime: ist(h1, m1), endTime: ist(h2, m2) })), select: { id: true, periodNumber: true } });
  periods.sort((a, b) => a.periodNumber - b.periodNumber);

  // ---- who teaches what
  log("teacher assignments");
  const homeroom = new Map<string, string>();
  const pre = TEACHERS.filter((t) => t.subjects[0] === "PRE");
  const pri = TEACHERS.filter((t) => t.subjects[0] === "PRI");
  SECTIONS.filter((s) => s.plan.band === "PRE").forEach((s, i) => homeroom.set(s.code, tName(pre[i])));
  SECTIONS.filter((s) => s.plan.band === "PRI").forEach((s, i) => homeroom.set(s.code, tName(pri[i])));
  for (const [code, name] of Object.entries(CLASS_TEACHER)) homeroom.set(code, name);
  const load = new Map<string, number>();
  const teach = new Map<string, Map<string, string>>();
  for (const s of SECTIONS) {
    const m = new Map<string, string>();
    for (const [code, n] of Object.entries(LOAD[s.plan.band])) {
      let who: string;
      const ht = homeroom.get(s.code)!;
      if (s.plan.band === "PRE" || (s.plan.band === "PRI" && ["ENG", "HIN", "MATH", "EVS"].includes(code))) who = ht;
      else if (TEACHERS.find((t) => tName(t) === ht)?.subjects.includes(code)) who = ht;
      else who = TEACHERS.filter((t) => t.subjects.includes(code)).map(tName).sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0))[0];
      m.set(code, who);
      load.set(who, (load.get(who) ?? 0) + n);
    }
    teach.set(s.code, m);
  }
  await prisma.classTeacherAssignment.createMany({ data: SECTIONS.map((s) => ({ schoolId: SCHOOL, academicYearId: Y, classId: s.classId, sectionId: s.sectionId, teacherId: TID.get(homeroom.get(s.code)!)! })) });
  const tsa = SECTIONS.flatMap((s) => [...teach.get(s.code)!].map(([code, who]) => ({ schoolId: SCHOOL, academicYearId: Y, classId: s.classId, sectionId: s.sectionId, subjectId: SID.get(code)!, teacherId: TID.get(who)! })));
  await prisma.teacherSubjectAssignment.createMany({ data: tsa });
  const tca = [...new Map(tsa.map((a) => [`${a.teacherId}|${a.sectionId}`, { schoolId: SCHOOL, academicYearId: Y, classId: a.classId, sectionId: a.sectionId, teacherId: a.teacherId }])).values()];
  await prisma.teacherClassAssignment.createMany({ data: tca });

  // ---- timetable (greedy, no teacher double-booked)
  log("timetables");
  const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const;
  const tts = await prisma.timetable.createManyAndReturn({ data: SECTIONS.map((s) => ({ schoolId: SCHOOL, academicYearId: Y, classId: s.classId, sectionId: s.sectionId, timetableName: `${s.name} weekly`, timetableCode: `TT-${s.code}`, status: "PUBLISHED" as const })), select: { id: true, sectionId: true } });
  const TT = new Map(tts.map((t) => [t.sectionId, t.id]));
  const busy = new Set<string>();
  const remaining = new Map(SECTIONS.map((s) => [s.code, new Map(Object.entries(LOAD[s.plan.band]))]));
  const entries: Array<{ timetableId: number; dayOfWeek: (typeof DAYS)[number]; periodId: number; subjectId: number; teacherId: number; roomNumber: string }> = [];
  for (let d = 0; d < DAYS.length; d++) for (let p = 0; p < periods.length; p++) for (const s of SECTIONS) {
    const rem = remaining.get(s.code)!;
    const today = entries.filter((e) => e.timetableId === TT.get(s.sectionId) && e.dayOfWeek === DAYS[d]).map((e) => e.subjectId);
    const cands = [...rem].filter(([, left]) => left > 0).sort((a, b) => b[1] - a[1] + (rnd() - 0.5) * 0.5);
    const free = (code: string) => !busy.has(`${teach.get(s.code)!.get(code)}|${d}|${p}`);
    const choice = cands.find(([c]) => free(c) && today.filter((x) => x === SID.get(c)).length < 2) ?? cands.find(([c]) => free(c));
    if (!choice) continue;
    const who = teach.get(s.code)!.get(choice[0])!;
    busy.add(`${who}|${d}|${p}`);
    rem.set(choice[0], choice[1] - 1);
    entries.push({ timetableId: TT.get(s.sectionId)!, dayOfWeek: DAYS[d], periodId: periods[p].id, subjectId: SID.get(choice[0])!, teacherId: TID.get(who)!, roomNumber: `R-${s.code}` });
  }
  await prisma.timetableEntry.createMany({ data: entries });
  log(`   ${entries.length} periods for ${SECTIONS.length} sections`);

  // ---- students, parents, enrollments
  log("students and parents");
  type Kid = { s: Sec; roll: number; fn: string; ln: string; g: string; dob: Date; email: string; pKey: string };
  type Fam = { key: string; fn: string; ln: string; email: string; rel: "FATHER" | "MOTHER"; phone: string };
  const kids: Kid[] = [];
  const fams: Fam[] = [];
  let k = 0;
  for (const c of CLASSES) {
    const secs = SECTIONS.filter((s) => s.plan === c);
    for (let i = 0; i < STUDENTS_PER_CLASS; i++) {
      const s = secs[i % secs.length];
      const roll = Math.floor(i / secs.length) + 1;
      const code = `${s.code}${String(roll).padStart(2, "0")}`.toLowerCase();
      const boy = rnd() < 0.52;
      let ln = pick(SURNAMES);
      let fam: Fam;
      if (k % 11 === 7 && fams.length > 4) { fam = fams[fams.length - 4]; ln = fam.ln; } // younger sibling of an earlier child
      else {
        const dad = rnd() < 0.7;
        fam = { key: code, fn: dad ? pick(DADS) : pick(MOMS), ln, email: `parent.${code}@${DOMAIN}`, rel: dad ? "FATHER" : "MOTHER", phone: `9${String(450000000 + k * 7919).slice(0, 9)}` };
        fams.push(fam);
      }
      const y = 2026 - c.age - (rnd() < 0.3 ? 1 : 0);
      kids.push({ s, roll, fn: boy ? pick(BOYS) : pick(GIRLS), ln, g: boy ? "Male" : "Female", dob: day(`${y}-${String(1 + Math.floor(rnd() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 28)).padStart(2, "0")}`), email: `student.${code}@${DOMAIN}`, pKey: fam.key });
      k++;
    }
  }
  const famBy = new Map(fams.map((f) => [f.key, f]));
  const studentUser = await makeUsers(kids.map((x) => x.email), "STUDENT", false);
  const parentUser = await makeUsers(fams.map((f) => f.email), "PARENT", false);
  const parentRows = await prisma.parent.createManyAndReturn({ data: fams.map((f) => ({ userId: parentUser.get(f.email)!, schoolId: SCHOOL, firstName: f.fn, lastName: f.ln, email: f.email, phoneNumber: f.phone, ...addr })), select: { id: true, email: true } });
  const PID = new Map(parentRows.map((p) => [p.email, p.id]));
  const studentRows = await prisma.student.createManyAndReturn({
    data: kids.map((x, i) => {
      const f = famBy.get(x.pKey)!;
      const parentName = `${f.fn} ${f.ln}`;
      return {
        schoolId: SCHOOL, userId: studentUser.get(x.email)!, firstName: x.fn, lastName: x.ln, dateOfBirth: x.dob, gender: x.g, email: x.email, phoneNumber: f.phone, ...addr,
        fatherName: f.rel === "FATHER" ? parentName : "", motherName: f.rel === "MOTHER" ? parentName : "", guardianName: parentName, guardianPhoneNumber: f.phone, guardianEmail: f.email,
        guardianAddress: addr.address, guardianCity: addr.city, guardianState: addr.state, guardianZipCode: addr.zipCode, guardianCountry: addr.country,
        admissionNumber: `ADM-2026-${String(i + 1).padStart(4, "0")}`, bloodGroup: pick(["A+", "B+", "O+", "AB+", "B-", "O-"]), house: pick(["Red", "Blue", "Green", "Yellow"]),
      };
    }),
    select: { id: true, email: true },
  });
  const STU = new Map(studentRows.map((s) => [s.email, s.id]));
  await prisma.parentStudent.createMany({ data: kids.map((x) => { const f = famBy.get(x.pKey)!; return { parentId: PID.get(f.email)!, studentId: STU.get(x.email)!, relationship: f.rel, isPrimary: true }; }) });
  const enrRows = await prisma.studentEnrollment.createManyAndReturn({
    data: kids.map((x) => ({ schoolId: SCHOOL, academicYearId: Y, termId: term?.id ?? null, classId: x.s.classId, sectionId: x.s.sectionId, studentId: STU.get(x.email)!, rollNumber: `${x.s.code}-${String(x.roll).padStart(2, "0")}`, admissionDate: day("2026-08-12"), status: "ACTIVE" as const })),
    select: { id: true, studentId: true },
  });
  const ENR = new Map(enrRows.map((e) => [e.studentId, e.id]));
  const enrolled = kids.map((x) => ({ ...x, enrollmentId: ENR.get(STU.get(x.email)!)! }));
  log(`   ${kids.length} students, ${fams.length} parents (${kids.length - fams.length} siblings share a parent)`);

  // ---- fees: through the app's own service
  log("fee plans, dues and payments (app fee service)");
  const sys: AuthUser = { id: accountantId, emailId: `accountant@${DOMAIN}`, accessLevel: "SCHOOL" as never, organizationId: ORG, schoolId: SCHOOL, academicYearId: Y, roleCodes: ["SUPER_ADMIN"], permissions: ["*"], isSuperAdmin: true, membershipType: null, memberSchoolId: SCHOOL };
  for (const c of CLASSES) {
    const [tu, an, ex] = FEES[c.band];
    await feesService.upsertClassStructure(sys, { schoolId: SCHOOL, academicYearId: Y, classId: CID.get(c.code), name: `${c.name} fees ${year.academicYear}`, lines: [
      { feeLineType: "TUITION", amount: tu, frequency: "MONTHLY" },
      { feeLineType: "ANNUAL", label: "Annual charges", amount: an, frequency: "ANNUAL" },
      { feeLineType: "EXAM", label: "Exam fee", amount: ex, frequency: "ANNUAL" },
    ] });
  }
  await pool(enrolled, 6, (x) => feesService.assignFeesForEnrollment(x.enrollmentId));
  const payers = enrolled.filter(() => rnd() < 0.72);
  let paid = 0;
  await pool(payers, 5, async (x) => {
    const [tu, an, ex] = FEES[x.s.plan.band];
    const mode = pick(["CASH", "CASH", "ONLINE", "ONLINE", "CHEQUE", "DEBIT_CARD"] as const);
    const f = famBy.get(x.pKey)!;
    try {
      await feesService.recordPayment(sys, { schoolId: SCHOOL, studentEnrollmentId: x.enrollmentId, amount: pick([an + tu * 3, an + ex + tu * 3, an + ex + tu * 5, an + tu]), modeOfPayment: mode, paidAt: day(pick(["2026-08-20", "2026-09-10", "2026-10-05", "2026-11-12"])), paidByName: `${f.fn} ${f.ln}`, referenceNo: mode === "CASH" ? undefined : `${mode.slice(0, 3)}-${x.enrollmentId}${Math.floor(rnd() * 900 + 100)}` });
      if (rnd() < 0.4) await feesService.recordPayment(sys, { schoolId: SCHOOL, studentEnrollmentId: x.enrollmentId, amount: tu * 3, modeOfPayment: "ONLINE", paidAt: day("2026-12-15"), paidByName: `${f.fn} ${f.ln}`, referenceNo: `UPI-${x.enrollmentId}${Math.floor(rnd() * 9000 + 1000)}` });
      paid++;
    } catch (e) { console.log("   payment skipped:", (e as Error).message); }
  });
  log(`   ${paid} students have paid, ${enrolled.length - paid} have only dues`);

  // ---- attendance
  log("attendance");
  const DATES = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-26"];
  const sessions = await prisma.attendanceSession.createManyAndReturn({
    data: SECTIONS.flatMap((s) => DATES.map((d) => ({ schoolId: SCHOOL, academicYearId: Y, classId: s.classId, sectionId: s.sectionId, attendanceDate: day(d), takenByTeacherId: TID.get(homeroom.get(s.code)!)!, status: "PUBLISHED" as const }))),
    select: { id: true, sectionId: true },
  });
  const rows = sessions.flatMap((sess) => enrolled.filter((x) => x.s.sectionId === sess.sectionId).map((x) => {
    const r = rnd();
    return { attendanceSessionId: sess.id, studentEnrollmentId: x.enrollmentId, status: (r < 0.88 ? "PRESENT" : r < 0.94 ? "ABSENT" : r < 0.97 ? "LEAVE" : "TARDY") as "PRESENT" };
  }));
  for (const c of chunk(rows, 1000)) await prisma.attendanceRow.createMany({ data: c });
  log(`   ${sessions.length} registers, ${rows.length} marks`);

  // ---- exams
  log("exams, papers, marks");
  for (const c of CLASSES) {
    const subs = Object.keys(LOAD[c.band]).filter((x) => !["PE", "ART"].includes(x));
    const studs = enrolled.filter((x) => x.s.plan === c);
    const ability = new Map(studs.map((x) => [x.enrollmentId, 0.45 + rnd() * 0.5]));
    for (const [name, code, date, total, published] of [["Half-Yearly Examination", `HY-${c.code}`, "2026-12-01", c.band === "PRE" ? 50 : 100, true], ["Unit Test 2", `UT2-${c.code}`, "2027-01-20", 25, false]] as const) {
      const exam = await prisma.exam.create({ data: { schoolId: SCHOOL, academicYearId: Y, termId: term?.id ?? null, classId: CID.get(c.code)!, examName: name, examCode: code, examDate: day(date), examTime: day(date), examMode: "OFFLINE", examStatus: published ? "PUBLISHED" : "DRAFT" } });
      const papers = await prisma.examPaper.createManyAndReturn({
        data: subs.map((sc, i) => { const d = new Date(day(date).getTime() + i * 86400000); return { examId: exam.id, paperName: SUBJECTS.find(([, x]) => x === sc)![0], paperCode: `${code}-${sc}`, paperDate: d, paperTime: d, paperDuration: published ? 180 : 45, totalMarks: total, passingMarks: Math.round(total * 0.33), startTime: d, endTime: d, paperStatus: published ? ("PUBLISHED" as const) : ("DRAFT" as const) }; }),
        select: { id: true, totalMarks: true },
      });
      if (!published) continue;
      const subsRows = await prisma.examSubmission.createManyAndReturn({ data: papers.flatMap((p) => studs.map((x) => ({ schoolId: SCHOOL, examId: exam.id, examPaperId: p.id, studentEnrollmentId: x.enrollmentId, status: "GRADED" as const }))), select: { id: true, examPaperId: true, studentEnrollmentId: true } });
      await prisma.examResult.createMany({ data: subsRows.map((sr) => {
        const tm = papers.find((p) => p.id === sr.examPaperId)!.totalMarks;
        const got = Math.max(0, Math.min(tm, Math.round(tm * (ability.get(sr.studentEnrollmentId)! + (rnd() - 0.5) * 0.2))));
        const pct = (got / tm) * 100;
        const grade = pct >= 90 ? "A1" : pct >= 80 ? "A2" : pct >= 70 ? "B1" : pct >= 60 ? "B2" : pct >= 50 ? "C1" : pct >= 40 ? "C2" : pct >= 33 ? "D" : "E";
        return { schoolId: SCHOOL, submissionId: sr.id, obtainedMarks: got, totalMarks: tm, percentage: Math.round(pct * 100) / 100, grade, resultStatus: "PUBLISHED" as const };
      }) });
    }
  }

  // ---- notices
  log("notices, LMS, library");
  const NOTICES: Array<[string, string, string | null, boolean]> = [
    ["Winter break: 28 Dec – 3 Jan", "School remains closed for winter break from 28 December to 3 January. Classes resume on Monday, 4 January.", null, true],
    ["Half-Yearly results published", "Half-Yearly results for all classes are now in the student and parent portals. Parent–teacher meeting on 9 January, 10 AM – 1 PM.", null, true],
    ["Annual Sports Day – 16 January", "Annual Sports Day will be held on 16 January on the school ground. Students report in house colours by 8:00 AM.", null, true],
    ["Fee reminder: third instalment", "The third fee instalment is due by 10 January. Pay at the accounts office or online.", null, true],
    ["Board practical exams (Class 10)", "Board practical exams for Class 10 begin 25 January. The detailed schedule is on the notice board.", "C10", true],
    ["Draft: Republic Day programme", "Programme details to be finalised.", null, false],
  ];
  await prisma.notice.createMany({ data: NOTICES.map(([title, body, cc, pub], i) => ({ schoolId: SCHOOL, academicYearId: Y, classId: cc ? CID.get(cc)! : null, title, body, publishedAt: pub ? new Date(Date.UTC(2026, 11, 20 + i)) : null, createdByUserId: principalId })) });

  // ---- LMS
  const COURSES: Array<[string, string, string, string, string, Array<[string, string[]]>]> = [
    ["C10", "Vikas Agarwal", "Mathematics – Class 10", "LMS-M10", "Real numbers, polynomials, quadratic equations", [["Unit 1: Real Numbers", ["Euclid's division lemma", "Fundamental theorem of arithmetic"]], ["Unit 2: Polynomials", ["Zeroes of a polynomial"]]]],
    ["C12", "Sanjay Rathore", "Physics – Class 12", "LMS-P12", "Electrostatics and current electricity", [["Electric Charges and Fields", ["Coulomb's law", "Electric field lines"]]]],
    ["C7", "Anjali Srivastava", "Science – Class 7", "LMS-S7", "Nutrition, heat, acids and bases", [["Nutrition in Plants", ["Photosynthesis"]], ["Heat", ["Conduction, convection and radiation"]]]],
    ["C3", "Seema Shukla", "English – Class 3", "LMS-E3", "Reading and grammar practice", [["Nouns and Pronouns", ["What is a noun?"]]]],
  ];
  for (const [cc, teacher, title, code, description, mods] of COURSES) {
    const course = await prisma.lmsCourse.create({ data: { schoolId: SCHOOL, academicYearId: Y, classId: CID.get(cc)!, teacherUserId: teacherUser.get(tEmail({ fn: teacher.split(" ")[0], ln: teacher.split(" ")[1] })) ?? null, title, code, description, status: "PUBLISHED" } });
    for (const [mi, [mt, lessons]] of mods.entries()) {
      const mod = await prisma.lmsModule.create({ data: { courseId: course.id, title: mt, sortOrder: mi + 1 } });
      await prisma.lmsLesson.createMany({ data: lessons.map((l, li) => ({ moduleId: mod.id, title: l, lessonType: "ARTICLE", content: `${l}: notes for the lesson.`, sortOrder: li + 1 })) });
    }
    await prisma.lmsEnrollment.createMany({ data: enrolled.filter((x) => x.s.classId === CID.get(cc)).map((x) => ({ courseId: course.id, studentEnrollmentId: x.enrollmentId })) });
  }

  // ---- library (some loans are overdue on purpose)
  await prisma.librarySettings.upsert({ where: { schoolId: SCHOOL }, create: { schoolId: SCHOOL }, update: {} });
  let acc = 1;
  const copies: Array<{ id: number; itemId: number }> = [];
  for (const [title, author, category, shelf, n, language] of BOOKS) {
    const item = await prisma.libraryItem.create({ data: { schoolId: SCHOOL, title, author, category, shelfLocation: shelf, language, copies: n, available: n } });
    const made = await prisma.libraryCopy.createManyAndReturn({ data: Array.from({ length: n }, () => ({ schoolId: SCHOOL, itemId: item.id, accessionNumber: `ACC-${String(acc++).padStart(6, "0")}` })), select: { id: true, itemId: true } });
    copies.push(...made);
  }
  const borrowers = enrolled.filter((x) => x.s.plan.band !== "PRE" && rnd() < 0.09).slice(0, 22);
  const loans: Array<{ copy: { id: number; itemId: number }; enrollmentId?: number; userId?: number; issued: string; due: string; returned?: string }> = [];
  let ci = 0;
  for (const b of borrowers) { const issued = pick(["2026-11-20", "2026-12-05", "2026-12-12", "2026-12-18"]); const due = new Date(day(issued).getTime() + 14 * 86400000).toISOString().slice(0, 10); loans.push({ copy: copies[ci++ % copies.length], enrollmentId: b.enrollmentId, issued, due }); }
  for (const name of ["Rahul Joshi", "Sanjay Rathore", "Kavita Nair"]) loans.push({ copy: copies[ci++ % copies.length], userId: teacherUser.get(tEmail({ fn: name.split(" ")[0], ln: name.split(" ")[1] }))!, issued: "2026-12-10", due: "2027-01-09" });
  for (const b of enrolled.filter((x) => x.s.plan.band === "SEC").slice(0, 4)) loans.push({ copy: copies[ci++ % copies.length], enrollmentId: b.enrollmentId, issued: "2026-11-02", due: "2026-11-16", returned: "2026-11-15" });
  for (const l of loans) {
    await prisma.libraryIssue.create({ data: { itemId: l.copy.itemId, copyId: l.copy.id, borrowerType: l.userId ? "STAFF" : "STUDENT", studentEnrollmentId: l.enrollmentId ?? null, borrowerUserId: l.userId ?? null, issuedById: staffUser.get(`librarian@${DOMAIN}`)!, issuedAt: day(l.issued), dueAt: day(l.due), returnedAt: l.returned ? day(l.returned) : null, returnCondition: l.returned ? "GOOD" : null } });
    if (!l.returned) await prisma.libraryCopy.update({ where: { id: l.copy.id }, data: { status: "ISSUED" } });
  }
  for (const itemId of new Set(copies.map((c) => c.itemId))) {
    const available = await prisma.libraryCopy.count({ where: { itemId, status: "AVAILABLE" } });
    await prisma.libraryItem.update({ where: { id: itemId }, data: { available } });
  }

  await seedHr((email) => (staffUser.get(email) ?? teacherUser.get(email))!);
  await writeDoc(SCHOOL, Y, year.academicYear, school.schoolName);
  log(`done in ${Math.round((Date.now() - t0) / 1000)}s`);
}

// ------------------------------------------------------------------ HR, leave and payroll (also used by --resume=hr)
async function seedHr(userOf: (email: string) => number) {
  // ---- HR + payroll
  log("HR, leave, payroll (app payroll calculation)");
  const BANKS = [["SBI", "SBIN0001234"], ["HDFC Bank", "HDFC0000456"], ["ICICI Bank", "ICIC0000789"], ["Punjab National Bank", "PUNB0123400"], ["Bank of Baroda", "BARB0GORAKH"]];
  const people = [
    ...STAFF.map((s) => ({ userId: userOf(s.email), fn: s.fn, ln: s.ln, email: s.email, des: s.des, type: "NON_TEACHING", basic: s.basic, special: s.special, dept: s.role === "STAFF" ? "Administration" : "Management" })),
    ...TEACHERS.map((t) => ({ userId: userOf(tEmail(t)), fn: t.fn, ln: t.ln, email: tEmail(t), des: t.des, type: "TEACHING", basic: t.basic, special: Math.round(t.basic * 0.06), dept: "Academics" })),
  ];
  await prisma.hrEmployee.createMany({ data: people.map((p, i) => { const [bank, ifsc] = pick(BANKS); return {
    schoolId: SCHOOL, userId: p.userId, employeeCode: `EMP-${String(i + 1).padStart(4, "0")}`, employeeType: p.type, firstName: p.fn, lastName: p.ln, email: p.email, phone: `98100${String(30001 + i)}`, department: p.dept, designation: p.des,
    joinDate: day(pick(["2022-04-01", "2023-04-01", "2024-07-01", "2025-04-01", "2026-04-01"])), basicPay: p.basic, da: Math.round(p.basic * 0.2), hra: Math.round(p.basic * 0.4), conveyance: 1600, specialAllowance: p.special,
    pfApplicable: p.basic >= 12000, uan: `1009${String(10000000 + i * 7331).slice(0, 8)}`, pan: `ABC${"PQRSTUVWXY"[i % 10]}${String(1000 + i)}${"KLMNP"[i % 5]}`, bankName: bank, bankAccountNo: String(30000000000 + i * 7331), ifsc,
  }; }) });
  const emp = new Map((await prisma.hrEmployee.findMany({ where: { schoolId: SCHOOL }, select: { id: true, email: true } })).map((e) => [e.email, e.id]));
  const LEAVE: Array<[string, string, string, string, string, string]> = [
    [tEmail({ fn: "Usha", ln: "Mishra" }), "2026-11-18", "2026-11-18", "UNPAID", "Family function", "APPROVED"],
    [tEmail({ fn: "Usha", ln: "Mishra" }), "2027-01-08", "2027-01-09", "CASUAL", "Personal work", "PENDING"],
    [tEmail({ fn: "Vikas", ln: "Agarwal" }), "2026-12-07", "2026-12-08", "SICK", "Fever", "APPROVED"],
    [tEmail({ fn: "Vikas", ln: "Agarwal" }), "2027-01-12", "2027-01-12", "CASUAL", "Bank work", "PENDING"],
    [tEmail({ fn: "Meera", ln: "Kulkarni" }), "2026-12-02", "2026-12-04", "EARNED", "Travel", "REJECTED"],
    [`office@${DOMAIN}`, "2026-12-11", "2026-12-12", "UNPAID", "Village visit", "APPROVED"],
    [`peon@${DOMAIN}`, "2027-01-05", "2027-01-06", "CASUAL", "Wedding in family", "PENDING"],
  ];
  await prisma.hrLeaveRequest.createMany({ data: LEAVE.map(([e, a, b, type, reason, status]) => ({ employeeId: emp.get(e)!, startDate: day(a), endDate: day(b), leaveType: type, reason, status })) });
  await prisma.payrollSettings.upsert({ where: { schoolId: SCHOOL }, create: { schoolId: SCHOOL }, update: {} });
  for (const [periodKey, state] of [["2026-10", "PAID"], ["2026-11", "PAID"], ["2026-12", "DRAFT"]] as const) {
    const { items } = await buildItems(SCHOOL, periodKey);
    const end = new Date(Date.UTC(Number(periodKey.slice(0, 4)), Number(periodKey.slice(5)), 1));
    await prisma.payrollRun.create({ data: { schoolId: SCHOOL, periodKey, status: state, finalizedAt: state === "PAID" ? end : null, paidAt: state === "PAID" ? end : null, items: { create: items } } });
  }

}

// ------------------------------------------------------------------ DEMO_ACCOUNTS.md, read back from the DB
async function writeDoc(schoolId: number, yearId: number, yearName: string, schoolName: string) {
  const staff = await prisma.staff.findMany({ where: { schoolId }, include: { user: { include: { roles: { include: { role: true } } } } }, orderBy: { id: "asc" } });
  const teachers = await prisma.teacher.findMany({ where: { schoolId }, include: { teacherSubjectAssignments: { include: { subject: true, section: true } }, classTeacherAssignments: { include: { section: true } } }, orderBy: { id: "asc" } });
  const enr = await prisma.studentEnrollment.findMany({ where: { schoolId, academicYearId: yearId }, include: { class: true, section: true, student: { include: { parentStudents: { include: { parent: true } } } } } });
  const emps = await prisma.hrEmployee.findMany({ where: { schoolId }, orderBy: { id: "asc" } });
  const order = new Map(CLASSES.map((c, i) => [c.code, i]));
  const L: string[] = [];
  L.push(`# ${schoolName}: demo accounts`, "",
    `- **App:** http://localhost:5173/login`,
    `- **Password for every school account below:** \`${PASSWORD}\``,
    `- **Academic year:** ${yearName} · generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC by \`npx tsx prisma/seed-demo.ts\``,
    "", "Logins follow a pattern: students are `student.<section><roll>@test.local` and parents are `parent.<section><roll>@test.local`. For example, `student.c10a03@test.local` is Class 10 A, roll 3. A parent of siblings has one login that shows every child.", "",
    "## 1. Platform", "", "| Who | Login | Password | Opens |", "|---|---|---|---|",
    "| Super Admin (organisations, plans, billing) | superadmin@erplms.local | `SuperAdmin@123` (backend/.env) | `/super` |",
    "| Organisation owner | your own owner login | your password | `/org` |", "",
    "## 2. Administration and office", "", "| Name | Role | Designation | Login | Opens |", "|---|---|---|---|---|");
  for (const s of staff) {
    const roles = s.user.roles.map((r) => r.role.roleCode).join(", ");
    L.push(`| ${s.firstName} ${s.lastName} | ${roles} | ${s.designation} | ${s.user.emailId} | ${/SCHOOL_ADMIN|COORDINATOR|ACCOUNTANT|HR_MANAGER|RECEPTIONIST/.test(roles) ? "admin workspace" : "staff portal `/staff`"} |`);
  }
  L.push("", "## 3. Teachers", "", "Teachers open the staff portal (`/staff`): their timetable, attendance and marks for their own sections, class fees (read-only), payslips and leave.", "", "| Name | Designation | Login | Class teacher of | Teaches |", "|---|---|---|---|---|");
  for (const t of teachers) {
    const by = new Map<string, string[]>();
    for (const a of t.teacherSubjectAssignments) { const k = a.subject.subjectName; if (!by.has(k)) by.set(k, []); by.get(k)!.push(a.section.sectionName); }
    L.push(`| ${t.firstName} ${t.lastName} | ${t.designation} | ${t.email} | ${t.classTeacherAssignments.map((c) => c.section.sectionName).join(", ") || "—"} | ${[...by].map(([k, v]) => `${k} (${v.join(", ")})`).join("; ")} |`);
  }
  L.push("", "## 4. Salaries", "", "Payroll for October and November 2026 is **paid**; December 2026 is a **draft**, so you can test recalculate, adjust, finalise and pay. Usha Mishra and Suresh Yadav have approved unpaid leave, which reduces their pay.", "", "| Employee | Code | Designation | Basic | Gross / month |", "|---|---|---|---|---|");
  for (const e of emps) {
    const gross = [e.basicPay, e.da, e.hra, e.conveyance, e.specialAllowance, e.otherAllowance].reduce((a, v) => a + Number(v), 0);
    L.push(`| ${e.firstName} ${e.lastName} | ${e.employeeCode} | ${e.designation} | ₹${Number(e.basicPay).toLocaleString("en-IN")} | ₹${gross.toLocaleString("en-IN")} |`);
  }
  L.push("", "## 5. Classes", "", "| Class | Sections | Students | Fees: tuition / month · annual · exam |", "|---|---|---|---|");
  for (const c of CLASSES) { const [tu, an, ex] = FEES[c.band]; L.push(`| ${c.name} | ${c.sections.map((s) => s.name).join(", ")} | ${enr.filter((e) => e.class.classCode === c.code).length} | ₹${tu} · ₹${an} · ₹${ex} |`); }
  L.push("", "## 6. Students and parents", "");
  const secs = [...new Map(enr.map((e) => [e.sectionId, e])).values()].sort((a, b) => (order.get(a.class.classCode) ?? 99) - (order.get(b.class.classCode) ?? 99) || a.section.sectionName.localeCompare(b.section.sectionName));
  const ct = new Map(teachers.flatMap((t) => t.classTeacherAssignments.map((c) => [c.sectionId, `${t.firstName} ${t.lastName}`] as const)));
  for (const sx of secs) {
    L.push(`### ${sx.class.className} · ${sx.section.sectionName} (class teacher: ${ct.get(sx.sectionId) ?? "—"})`, "", "| Roll | Student | Student login | Parent | Parent login |", "|---|---|---|---|---|");
    for (const e of enr.filter((x) => x.sectionId === sx.sectionId).sort((a, b) => a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }))) {
      const p = e.student.parentStudents[0]?.parent;
      L.push(`| ${e.rollNumber} | ${e.student.firstName} ${e.student.lastName} | ${e.student.email} | ${p ? `${p.firstName} ${p.lastName}` : "—"} | ${p?.email ?? "—"} |`);
    }
    L.push("");
  }
  const fam = new Map<string, string[]>();
  for (const e of enr) for (const ps of e.student.parentStudents) { if (!fam.has(ps.parent.email)) fam.set(ps.parent.email, []); fam.get(ps.parent.email)!.push(`${e.student.firstName} ${e.student.lastName} (${e.class.className} ${e.section.sectionName})`); }
  L.push("## 7. Parents with more than one child", "", "Use these to test the child switcher in the parent portal.", "", "| Parent login | Children |", "|---|---|");
  for (const [k, v] of fam) if (v.length > 1) L.push(`| ${k} | ${v.join(", ")} |`);
  L.push("", "## 8. What is in each module", "",
    "- **Timetable:** a weekly timetable (Mon–Sat, 6 periods, 8:30 AM – 12:50 PM) for every section, with no teacher double-booked.",
    "- **Attendance:** registers for 14–19 and 21–24, 26 Dec 2026 for every section (about 88% present, with some absent, leave and late).",
    "- **Exams:** the *Half-Yearly Examination* has marks and **published** results for every class. *Unit Test 2* (out of 25) has papers but **no marks**, so you can test marks entry and publishing.",
    "- **Fees:** a fee plan for every class with dues generated. About 70% of students have paid one or two instalments (cash, online, cheque, card); the rest only have dues.",
    "- **Notices:** 5 published, one of them for Class 10 only, and 1 draft.",
    "- **LMS:** Mathematics (Class 10), Physics (Class 12), Science (Class 7) and English (Class 3), with their classes enrolled.",
    "- **Library:** 15 titles and 44 copies (ACC-000001 onwards). There are about 20 student loans (some issued in November, so **overdue**), 3 staff loans and 4 returned loans.",
    "- **HR:** every employee has a salary, bank details, PAN, UAN and PF. Leave includes approved unpaid days (Usha Mishra, Suresh Yadav), approved sick leave, pending requests (Usha, Vikas, Ram Lal) and one rejected request (Meera).",
    "- **Payroll:** October and November 2026 are paid; December 2026 is a draft.",
    "", "## 9. Known limits", "",
    "- The **Librarian** has the STAFF role, which has no library permission. To test the issue and return desk, use the Principal or Vice Principal, or grant `school.library.manage` under Org → Permissions.",
    "- The **Academic Coordinator** role has no Notices or LMS access (role template).",
  );
  writeFileSync(DOC, L.join("\n") + "\n");
  log(`wrote ${DOC}`);
}

main()
  .catch((e) => { console.error("FAILED:", e?.stack ?? e); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); setTimeout(() => process.exit(process.exitCode ?? 0), 500); });
