import { Award, BookMarked, CalendarCheck, CalendarDays, CalendarRange, FileText, GraduationCap, IndianRupee, Library, Megaphone } from "lucide-react";
import { PortalLayout, type PortalNavItem } from "@/components/layouts/PortalLayout";

/** /student: a student's own portal. Every page shows only their own records. */
export const STUDENT_NAV: PortalNavItem[] = [
  { path: "home", label: "Home", icon: GraduationCap, module: "STUDENT_PORTAL", group: "overview", mobile: true },
  { path: "attendance", label: "Attendance", icon: CalendarCheck, module: "ATTENDANCE", group: "academics", mobile: true },
  { path: "timetable", label: "Timetable", icon: CalendarDays, module: "TIMETABLE", group: "academics" },
  { path: "my-results", label: "Results", icon: Award, module: "EXAMS", group: "academics", mobile: true },
  { path: "lms", label: "Learning", icon: BookMarked, module: "LMS", group: "learning", mobile: true },
  { path: "library", label: "My books", icon: Library, module: "LIBRARY", group: "learning" },
  { path: "my-fees", label: "Fees", icon: IndianRupee, module: "FEES", group: "finance", mobile: true },
  { path: "calendar", label: "Calendar", icon: CalendarRange, module: "CORE", group: "overview" },
  { path: "documents", label: "Documents", icon: FileText, module: "CORE", group: "overview" },
  { path: "notices", label: "Notices", icon: Megaphone, module: "COMMUNICATION", group: "overview" },
];

export function StudentLayout() {
  return <PortalLayout portal="student" items={STUDENT_NAV} />;
}
