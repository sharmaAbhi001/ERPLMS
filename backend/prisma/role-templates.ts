/**
 * The permission list and the starting roles every organization and school copies.
 * Used by `prisma/seed.ts` and `prisma/apply-role-update.ts`.
 */
import type { PermissionScopeLevel } from "../src/generated/prisma";

type PermDef = {
  code: string;
  name: string;
  module: string;
  action: string;
  scopeLevel: PermissionScopeLevel;
  description?: string;
};

export const PERMISSIONS: PermDef[] = [
  { code: "platform.orgs.read", name: "Read organizations", module: "platform", action: "read", scopeLevel: "PLATFORM" },
  { code: "platform.orgs.create", name: "Create organizations", module: "platform", action: "create", scopeLevel: "PLATFORM" },
  { code: "platform.orgs.manage", name: "Manage organizations", module: "platform", action: "manage", scopeLevel: "PLATFORM" },

  { code: "org.schools.read", name: "Read schools", module: "schools", action: "read", scopeLevel: "ORGANIZATION" },
  { code: "org.schools.create", name: "Create schools", module: "schools", action: "create", scopeLevel: "ORGANIZATION" },
  { code: "org.schools.manage", name: "Manage schools", module: "schools", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.staff.read", name: "Read org staff", module: "staff", action: "read", scopeLevel: "ORGANIZATION" },
  { code: "org.staff.manage", name: "Manage org staff", module: "staff", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.settings.manage", name: "Manage org settings", module: "settings", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.rbac.read", name: "Read org RBAC", module: "rbac", action: "read", scopeLevel: "ORGANIZATION" },
  { code: "org.rbac.manage", name: "Manage org RBAC", module: "rbac", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.roles.configure", name: "Configure role permissions", module: "rbac", action: "manage", scopeLevel: "ORGANIZATION" },

  { code: "school.academics.read", name: "Read academics", module: "academics", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.academics.manage", name: "Manage academics", module: "academics", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.classes.read", name: "Read classes", module: "classes", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.classes.manage", name: "Manage classes", module: "classes", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.students.read", name: "Read students", module: "students", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.students.manage", name: "Manage students", module: "students", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.students.read.assigned", name: "Read students in assigned classes", module: "students", action: "read", scopeLevel: "SCHOOL", description: "Teacher: only students in sections the user teaches or is class teacher of" },
  { code: "school.students.read.own", name: "Read own children", module: "students", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only students linked to the caller" },
  { code: "school.teachers.read", name: "Read teachers", module: "teachers", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.teachers.manage", name: "Manage teachers", module: "teachers", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.staff.read", name: "Read school staff", module: "staff", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.staff.manage", name: "Manage school staff", module: "staff", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.subjects.read", name: "Read subjects", module: "subjects", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.subjects.manage", name: "Manage subjects", module: "subjects", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.fees.read", name: "Read fees", module: "fees", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.fees.manage", name: "Manage fees", module: "fees", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.fees.read.assigned", name: "Read fees of own class", module: "fees", action: "read", scopeLevel: "SCHOOL", description: "Class teacher: read-only fees for the sections they are class teacher of" },
  { code: "school.fees.read.own", name: "Read own fees", module: "fees", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own or their children's fees" },
  { code: "school.timetable.read", name: "Read timetable", module: "timetable", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.timetable.manage", name: "Manage timetable", module: "timetable", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.timetable.read.own", name: "Read own timetable", module: "timetable", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own class timetable" },
  { code: "school.attendance.read", name: "Read attendance", module: "attendance", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.attendance.manage", name: "Manage attendance", module: "attendance", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.attendance.read.assigned", name: "Read attendance of assigned classes", module: "attendance", action: "read", scopeLevel: "SCHOOL", description: "Teacher: only sections the user teaches or is class teacher of" },
  { code: "school.attendance.manage.assigned", name: "Take attendance for assigned classes", module: "attendance", action: "manage", scopeLevel: "SCHOOL", description: "Teacher: mark attendance only for their own sections" },
  { code: "school.attendance.read.own", name: "Read own attendance", module: "attendance", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own or their children's attendance" },
  { code: "school.exams.read", name: "Read exams", module: "exams", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.exams.manage", name: "Manage exams", module: "exams", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.exams.read.assigned", name: "Read exams of assigned classes", module: "exams", action: "read", scopeLevel: "SCHOOL", description: "Teacher: exams and marks for their own classes only" },
  { code: "school.exams.manage.assigned", name: "Enter marks for assigned classes", module: "exams", action: "manage", scopeLevel: "SCHOOL", description: "Teacher: create exams and enter marks for their own sections; publishing needs school.exams.manage" },
  { code: "school.exams.read.own", name: "Read own results", module: "exams", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own or their children's results" },
  { code: "school.parents.read", name: "Read parents", module: "parents", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.parents.manage", name: "Manage parents", module: "parents", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.users.manage", name: "Manage school users", module: "users", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.rbac.manage", name: "Manage school RBAC", module: "rbac", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.lms.read", name: "Read LMS", module: "lms", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.lms.manage", name: "Manage LMS", module: "lms", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.communication.read", name: "Read notices", module: "communication", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.communication.manage", name: "Manage notices", module: "communication", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.import.manage", name: "Import data", module: "import", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.analytics.read", name: "Read analytics", module: "analytics", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.ai.use", name: "Use AI assistants", module: "ai", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.transport.read", name: "Read transport", module: "transport", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.transport.manage", name: "Manage transport", module: "transport", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.library.read", name: "Read library", module: "library", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.library.manage", name: "Manage library", module: "library", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.hostel.read", name: "Read hostel", module: "hostel", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.hostel.manage", name: "Manage hostel", module: "hostel", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.hr.read", name: "Read HR", module: "hr", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.hr.manage", name: "Manage HR", module: "hr", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.payroll.read", name: "Read payroll", module: "payroll", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.payroll.manage", name: "Manage payroll", module: "payroll", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.documents.manage", name: "Manage student documents", module: "students", action: "manage", scopeLevel: "SCHOOL" },
  { code: "platform.billing.manage", name: "Manage billing", module: "platform", action: "manage", scopeLevel: "PLATFORM" },
  { code: "platform.audit.read", name: "Read platform audit", module: "platform", action: "read", scopeLevel: "PLATFORM" },
  { code: "org.analytics.read", name: "Read org analytics", module: "analytics", action: "read", scopeLevel: "ORGANIZATION" },
];

const ALL_SCHOOL = PERMISSIONS.filter((p) => p.scopeLevel === "SCHOOL").map((p) => p.code);
const ALL_ORG = PERMISSIONS.filter((p) => p.scopeLevel === "ORGANIZATION").map((p) => p.code);

export const ROLE_TEMPLATES: {
  code: string;
  name: string;
  permissions: string[] | "*";
}[] = [
  { code: "SUPER_ADMIN", name: "Super Admin", permissions: "*" },
  {
    code: "ORG_OWNER",
    name: "Organization Owner",
    permissions: [...ALL_ORG, ...ALL_SCHOOL],
  },
  {
    code: "ORG_ADMIN",
    name: "Organization Admin",
    permissions: [
      "org.schools.read",
      "org.schools.create",
      "org.schools.manage",
      "org.staff.read",
      "org.staff.manage",
      "org.rbac.read",
      "org.roles.configure",
      ...ALL_SCHOOL,
    ],
  },
  {
    code: "ORG_STAFF",
    name: "Organization Staff",
    permissions: [
      "org.schools.read",
      "org.staff.read",
      "org.rbac.read",
      "school.academics.read",
      "school.classes.read",
      "school.students.read",
      "school.teachers.read",
      "school.staff.read",
      "school.subjects.read",
      "school.fees.read",
      "school.timetable.read",
      "school.attendance.read",
      "school.exams.read",
      "school.parents.read",
    ],
  },
  {
    code: "SCHOOL_ADMIN",
    name: "School Admin",
    permissions: ALL_SCHOOL,
  },
  {
    code: "ACADEMIC_COORDINATOR",
    name: "Academic Coordinator",
    permissions: [
      "school.academics.read",
      "school.academics.manage",
      "school.classes.read",
      "school.classes.manage",
      "school.students.read",
      "school.students.manage",
      "school.teachers.read",
      "school.subjects.read",
      "school.subjects.manage",
      "school.timetable.read",
      "school.timetable.manage",
      "school.exams.read",
      "school.exams.manage",
      "school.attendance.read",
      "school.lms.read",
      "school.lms.manage",
      "school.import.manage",
      "school.communication.read",
      "school.communication.manage",
    ],
  },
  {
    code: "TEACHER",
    name: "Teacher",
    // Row-scoped: a teacher works only with the sections they teach or class-teach
    // (see src/common/sectionScope.ts). Grant the bare school.*.read codes from the
    // RBAC matrix only to deliberately widen a teacher to the whole school.
    permissions: [
      "school.academics.read",
      "school.classes.read",
      "school.students.read.assigned",
      "school.subjects.read",
      "school.timetable.read",
      "school.attendance.read.assigned",
      "school.attendance.manage.assigned",
      "school.exams.read.assigned",
      "school.exams.manage.assigned",
      "school.fees.read.assigned",
      "school.lms.read",
      "school.lms.manage",
      "school.communication.read",
      "school.ai.use",
    ],
  },
  {
    code: "ACCOUNTANT",
    name: "Accountant",
    permissions: [
      "school.students.read",
      "school.fees.read",
      "school.fees.manage",
      "school.parents.read",
      "school.communication.read",
    ],
  },
  {
    code: "LIBRARIAN",
    name: "Librarian",
    permissions: ["school.library.read", "school.library.manage", "school.communication.read"],
  },
  {
    code: "HR_MANAGER",
    name: "HR Manager",
    permissions: [
      "school.hr.read",
      "school.hr.manage",
      "school.payroll.read",
      "school.payroll.manage",
      "school.staff.read",
      "school.teachers.read",
      "school.communication.read",
    ],
  },
  {
    code: "RECEPTIONIST",
    name: "Receptionist",
    // Front desk: admissions and parent contacts. No fees, marks or salaries.
    permissions: [
      "school.academics.read",
      "school.classes.read",
      "school.students.read",
      "school.students.manage",
      "school.parents.read",
      "school.parents.manage",
      "school.teachers.read",
      "school.communication.read",
    ],
  },
  {
    code: "STAFF",
    name: "Staff",
    // Office assistants, guards, peons: only their own leave, payslips, books and the
    // notices. Self-service pages need no permission code. Anyone who needs student or
    // fee data gets a role made for that job instead.
    permissions: ["school.communication.read"],
  },
  {
    code: "STUDENT",
    name: "Student",
    // Self-service only. Never grant a bare school.*.read here: those codes gate the
    // staff-wide directories, fee registers and reports for the entire school.
    permissions: [
      "school.timetable.read.own",
      "school.exams.read.own",
      "school.fees.read.own",
      "school.attendance.read.own",
      "school.lms.read",
      "school.communication.read",
    ],
  },
  {
    code: "PARENT",
    name: "Parent",
    // Self-service only -- scoped to linked children. See the STUDENT note above.
    permissions: [
      "school.students.read.own",
      "school.fees.read.own",
      "school.timetable.read.own",
      "school.exams.read.own",
      "school.attendance.read.own",
      "school.lms.read",
      "school.communication.read",
    ],
  },
];
