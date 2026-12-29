import {
  Award,
  BookMarked,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  FileBadge,
  IndianRupee,
  LayoutDashboard,
  Library,
  LibraryBig,
  Megaphone,
  Plane,
  Users,
  Wallet,
} from "lucide-react";
import { PortalLayout, type PortalNavItem } from "@/components/layouts/PortalLayout";

/**
 * /staff: teachers and non-teaching staff. Class pages appear only with the matching
 * permission (wide or `.assigned`); the API scopes every row to the teacher's own
 * sections. Payslips, leave and books are self-service and always the person's own.
 */
export const STAFF_NAV: PortalNavItem[] = [
  { path: "home", label: "Home", icon: LayoutDashboard, module: "CORE", group: "overview", mobile: true },
  {
    path: "timetable",
    label: "My timetable",
    icon: CalendarDays,
    module: "TIMETABLE",
    group: "overview",
    when: (c) => c.isTeacher,
    mobile: true,
  },
  {
    path: "students",
    label: "My students",
    icon: Users,
    module: "STUDENTS",
    permission: ["school.students.read", "school.students.read.assigned"],
    group: "people",
    match: /^students\/\d+/,
  },
  {
    path: "attendance",
    label: "Attendance",
    icon: ClipboardCheck,
    module: "ATTENDANCE",
    permission: ["school.attendance.manage", "school.attendance.manage.assigned"],
    group: "academics",
    mobile: true,
  },
  {
    path: "exams",
    label: "Marks entry",
    icon: FileBadge,
    module: "EXAMS",
    permission: ["school.exams.manage", "school.exams.manage.assigned"],
    group: "academics",
  },
  {
    path: "results",
    label: "Results",
    icon: Award,
    module: "EXAMS",
    permission: ["school.exams.read", "school.exams.read.assigned"],
    group: "academics",
  },
  {
    path: "fees/payments",
    label: "Class fees",
    icon: IndianRupee,
    module: "FEES",
    permission: ["school.fees.read", "school.fees.read.assigned"],
    group: "finance",
  },
  { path: "lms", label: "Learning", icon: BookMarked, module: "LMS", permission: "school.lms.read", group: "learning" },
  {
    path: "library-desk",
    label: "Library desk",
    icon: LibraryBig,
    module: "LIBRARY",
    permission: "school.library.read",
    group: "operations",
  },
  { path: "payslips", label: "My payslips", icon: Wallet, module: "PAYROLL", group: "finance", mobile: true },
  { path: "leave", label: "My leave", icon: Plane, module: "HR", group: "operations" },
  { path: "library", label: "My books", icon: Library, module: "LIBRARY", group: "learning" },
  { path: "calendar", label: "Calendar", icon: CalendarRange, module: "CORE", group: "overview" },
  { path: "notices", label: "Notices", icon: Megaphone, module: "COMMUNICATION", group: "overview" },
];

export function StaffLayout() {
  return <PortalLayout portal="staff" items={STAFF_NAV} />;
}
