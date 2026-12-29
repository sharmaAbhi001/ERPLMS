export type NavItem = {
  label: string;
  path: string;
  description: string;
};

export const domains: NavItem[] = [
  { label: "Home", path: "/", description: "ERPLMS overview" },
  { label: "API Health", path: "/health", description: "Backend connectivity" },
  { label: "Auth", path: "/domains/auth", description: "Sessions and OTP" },
  { label: "Users", path: "/domains/users", description: "Users and creator profiles" },
  { label: "RBAC", path: "/domains/rbac", description: "Roles and permissions" },
  { label: "Plans", path: "/domains/plans", description: "Plans and subscriptions" },
  { label: "Schools", path: "/domains/schools", description: "School tenancy" },
  { label: "Academics", path: "/domains/academics", description: "Years, terms, classes" },
  { label: "Students", path: "/domains/students", description: "Students and enrollments" },
  { label: "Teachers", path: "/domains/teachers", description: "Teachers and assignments" },
  { label: "Parents", path: "/domains/parents", description: "Parents linkage" },
  { label: "Staff", path: "/domains/staff", description: "Non-teaching staff" },
  { label: "Subjects", path: "/domains/subjects", description: "Subject catalog" },
  { label: "Timetable", path: "/domains/timetable", description: "Periods and schedules" },
  { label: "Attendance", path: "/domains/attendance", description: "Sessions and summaries" },
  { label: "Fees", path: "/domains/fees", description: "Structures and invoices" },
  { label: "Exams", path: "/domains/exams", description: "Papers and results" },
];
