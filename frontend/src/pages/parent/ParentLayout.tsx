import { Award, BookMarked, CalendarCheck, CalendarDays, CalendarRange, FileText, House, IndianRupee, Library, Megaphone } from "lucide-react";
import { PortalLayout, type PortalNavItem } from "@/components/layouts/PortalLayout";

/** /parent: a guardian's portal, scoped to their linked children. */
export const PARENT_NAV: PortalNavItem[] = [
  { path: "home", label: "Home", icon: House, module: "PARENT_PORTAL", group: "overview", mobile: true },
  { path: "attendance", label: "Attendance", icon: CalendarCheck, module: "ATTENDANCE", group: "academics", mobile: true },
  { path: "timetable", label: "Timetable", icon: CalendarDays, module: "TIMETABLE", group: "academics" },
  { path: "my-results", label: "Results", icon: Award, module: "EXAMS", group: "academics", mobile: true },
  { path: "my-fees", label: "Fees & receipts", icon: IndianRupee, module: "FEES", group: "finance", mobile: true },
  { path: "library", label: "Library books", icon: Library, module: "LIBRARY", group: "learning" },
  { path: "lms", label: "Learning", icon: BookMarked, module: "LMS", group: "learning" },
  { path: "calendar", label: "Calendar", icon: CalendarRange, module: "CORE", group: "overview" },
  { path: "documents", label: "Documents", icon: FileText, module: "CORE", group: "overview" },
  { path: "notices", label: "Notices", icon: Megaphone, module: "COMMUNICATION", group: "overview" },
];

export function ParentLayout() {
  return <PortalLayout portal="parent" items={PARENT_NAV} />;
}
