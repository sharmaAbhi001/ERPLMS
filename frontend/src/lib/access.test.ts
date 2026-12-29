import { describe, expect, it } from "vitest";
import { checkAccess, portalOf, seesSchoolFigures } from "./access";
import type { AuthUser } from "./auth";
import { MODULE_NAV } from "./modules";

const person = (role: string, permissions: string[]) =>
  ({ id: 1, isSuperAdmin: false, schoolId: 1, organizationId: 1, accessLevel: "SCHOOL", roleCodes: [role], permissions }) as unknown as AuthUser;
const pages = (user: AuthUser) => MODULE_NAV.filter((i) => checkAccess(i, user, null) === "ok").map((i) => i.path);

const librarian = person("LIBRARIAN", ["school.library.read", "school.library.manage", "school.communication.read"]);
const hr = person("HR_MANAGER", ["school.hr.read", "school.payroll.read", "school.staff.read", "school.teachers.read", "school.communication.read"]);
const receptionist = person("RECEPTIONIST", ["school.academics.read", "school.classes.read", "school.students.read", "school.parents.read"]);
const staff = person("STAFF", ["school.communication.read"]);

describe("who works where", () => {
  it("puts librarians and other staff in the staff portal, HR and reception in the workspace", () => {
    expect([librarian, staff, hr, receptionist].map(portalOf)).toEqual(["staff", "staff", null, null]);
  });
  it("shows school figures only to people who may ask for them", () => {
    expect([librarian, staff, hr, receptionist].map(seesSchoolFigures)).toEqual([false, false, false, true]);
  });
  it("keeps students and fees away from HR, and fees and salaries away from reception", () => {
    expect(pages(hr)).toEqual(expect.arrayContaining(["ops/hr", "ops/payroll", "me/leave"]));
    expect(pages(hr)).not.toEqual(expect.arrayContaining(["students"]));
    expect(pages(hr)).not.toContain("fees");
    expect(pages(receptionist)).toContain("students");
    for (const p of ["fees", "ops/payroll", "exams"]) expect(pages(receptionist)).not.toContain(p);
  });
  it("hides personal pages from accounts outside a school", () => {
    const owner = { ...person("ORG_OWNER", ["org.schools.read"]), schoolId: null } as AuthUser;
    expect(pages(owner)).not.toContain("me/leave");
  });
});
