export type NavGroup =
  | "overview"
  | "people"
  | "academics"
  | "finance"
  | "learning"
  | "insights"
  | "operations"
  | "portals"
  | "mine";

export const NAV_GROUP_ORDER: NavGroup[] = [
  "overview",
  "people",
  "academics",
  "finance",
  "learning",
  "insights",
  "operations",
  "portals",
  "mine",
];

export type ModuleNavItem = {
  code: string;
  labelKey: string;
  path: string;
  /** Code needed to open the page. An array means any one of them (wide or `.assigned`). */
  permission?: string | string[];
  /** When true, NavLink only matches this path exactly (needed for /fees vs /fees/payments). */
  end?: boolean;
  group?: NavGroup;
  /** Who the page is for. Defaults to staff only. See lib/access.ts. */
  audience?: Array<"staff" | "parent" | "student">;
  /** The signed-in person's own records; hidden from accounts that work outside a school. */
  own?: boolean;
  children?: ModuleNavItem[];
};

const FAMILY: ModuleNavItem["audience"] = ["parent", "student"];
const EVERYONE: ModuleNavItem["audience"] = ["staff", "parent", "student"];

export const MODULE_NAV: ModuleNavItem[] = [
  { code: "CORE", labelKey: "nav.dashboard", path: "dashboard", group: "overview" },
  { code: "ACADEMICS", labelKey: "nav.academics", path: "academics", permission: "school.academics.read", group: "academics" },
  { code: "ACADEMICS", labelKey: "nav.classes", path: "classes", permission: "school.classes.read", group: "academics" },
  { code: "STUDENTS", labelKey: "nav.students", path: "students", permission: ["school.students.read", "school.students.read.assigned"], group: "people" },
  { code: "TEACHERS", labelKey: "nav.teachers", path: "teachers", permission: "school.teachers.read", group: "people" },
  { code: "STAFF", labelKey: "nav.staff", path: "staff", permission: "school.staff.read", group: "people" },
  { code: "PARENTS", labelKey: "nav.parents", path: "parents", permission: "school.parents.read", group: "people" },
  { code: "ACADEMICS", labelKey: "nav.subjects", path: "subjects", permission: "school.subjects.read", group: "academics" },
  {
    code: "FEES",
    labelKey: "nav.fees",
    path: "fees",
    permission: ["school.fees.read", "school.fees.read.assigned"],
    group: "finance",
    children: [
      {
        code: "FEES",
        labelKey: "nav.feeStructure",
        path: "fees",
        permission: "school.fees.read",
        end: true,
      },
      {
        code: "FEES",
        labelKey: "nav.feePayments",
        path: "fees/payments",
        permission: ["school.fees.read", "school.fees.read.assigned"],
      },
      {
        code: "FEES",
        labelKey: "nav.feeReports",
        path: "fees/reports",
        permission: ["school.fees.read", "school.fees.read.assigned"],
      },
      {
        code: "FEES",
        labelKey: "nav.feeRules",
        path: "fees/rules",
        permission: "school.fees.read",
      },
    ],
  },
  { code: "CORE", labelKey: "nav.calendar", path: "calendar", group: "overview", audience: EVERYONE },
  { code: "TIMETABLE", labelKey: "nav.timetable", path: "timetable", permission: "school.timetable.read", group: "academics" },
  { code: "ATTENDANCE", labelKey: "nav.attendance", path: "attendance", permission: ["school.attendance.read", "school.attendance.read.assigned"], group: "academics" },
  { code: "EXAMS", labelKey: "nav.exams", path: "exams", permission: ["school.exams.read", "school.exams.read.assigned"], group: "academics" },
  { code: "EXAMS", labelKey: "nav.results", path: "results", permission: ["school.exams.read", "school.exams.read.assigned"], group: "academics" },
  { code: "IMPORT", labelKey: "nav.import", path: "import", permission: "school.import.manage", group: "operations" },
  { code: "COMMUNICATION", labelKey: "nav.notices", path: "notices", permission: "school.communication.read", group: "learning", audience: EVERYONE },
  { code: "LMS", labelKey: "nav.lms", path: "lms", permission: "school.lms.read", group: "learning", audience: EVERYONE },
  { code: "ANALYTICS", labelKey: "nav.analytics", path: "analytics", permission: "school.analytics.read", group: "insights" },
  { code: "AI", labelKey: "nav.ai", path: "ai", permission: "school.ai.use", group: "insights" },
  { code: "TRANSPORT", labelKey: "nav.transport", path: "ops/transport", permission: "school.transport.read", group: "operations" },
  { code: "LIBRARY", labelKey: "nav.library", path: "ops/library", permission: "school.library.read", group: "operations" },
  { code: "HOSTEL", labelKey: "nav.hostel", path: "ops/hostel", permission: "school.hostel.read", group: "operations" },
  { code: "HR", labelKey: "nav.hr", path: "ops/hr", permission: "school.hr.read", group: "operations" },
  { code: "PAYROLL", labelKey: "nav.payroll", path: "ops/payroll", permission: "school.payroll.read", group: "operations" },
  { code: "PARENT_PORTAL", labelKey: "nav.portalParent", path: "portal/parent", group: "portals", audience: ["parent"] },
  { code: "STUDENT_PORTAL", labelKey: "nav.portalStudent", path: "portal/student", group: "portals", audience: ["student"] },
  // Self-service fee view. Gated on the `.own` code so it shows for students and
  // parents -- who no longer hold the school-wide school.fees.read -- and stays
  // hidden for staff, who have the full Fees section instead.
  { code: "FEES", labelKey: "nav.myFees", path: "my-fees", permission: "school.fees.read.own", group: "portals", audience: FAMILY },
  { code: "EXAMS", labelKey: "nav.myResults", path: "my-results", permission: "school.exams.read.own", group: "portals", audience: FAMILY },
  { code: "HR", labelKey: "nav.myLeave", path: "me/leave", group: "mine", own: true },
  { code: "PAYROLL", labelKey: "nav.myPayslips", path: "me/payslips", group: "mine", own: true },
  { code: "LIBRARY", labelKey: "nav.myBooks", path: "me/books", group: "mine", own: true },
];

/** Routes that exist but are not in the sidebar; they inherit their parent's gates. */
const EXTRA_ROUTES: ModuleNavItem[] = [
  { code: "STUDENTS", labelKey: "nav.yearMove", path: "year-move", permission: "school.academics.manage" },
  { code: "FEES", labelKey: "nav.fees", path: "fees/categories", permission: "school.fees.read" },
  { code: "FEES", labelKey: "nav.fees", path: "fees/invoices", permission: "school.fees.read" },
  { code: "TIMETABLE", labelKey: "nav.timetable", path: "timetable/periods", permission: "school.timetable.read" },
  { code: "ACADEMICS", labelKey: "nav.academics", path: "academics/terms", permission: "school.academics.read" },
];

/** The nav entry that governs a session sub-path, e.g. "students/12" -> Students. */
export function navItemForSessionPath(rest: string): ModuleNavItem | undefined {
  if (!rest) return undefined;
  const items: ModuleNavItem[] = [...EXTRA_ROUTES];
  for (const item of MODULE_NAV) {
    items.push(item);
    if (item.children) items.push(...item.children);
  }
  return items
    .filter((item) => rest === item.path || rest.startsWith(`${item.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
}
