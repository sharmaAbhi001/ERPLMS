const NAMES: Record<string, string> = {
  ORG_OWNER: "Organization owner",
  ORG_ADMIN: "Organization admin",
  ORG_STAFF: "Organization staff",
  SCHOOL_ADMIN: "School admin",
  ACADEMIC_COORDINATOR: "Academic coordinator",
  ACCOUNTANT: "Accountant",
  HR_MANAGER: "HR manager",
  RECEPTIONIST: "Receptionist",
  LIBRARIAN: "Librarian",
  TEACHER: "Teacher",
  STAFF: "Staff",
  PARENT: "Parent",
  STUDENT: "Student",
};

/** A role as people say it. Roles a school made itself are tidied from their code. */
export function roleName(code?: string | null): string {
  if (!code) return "Member";
  return NAMES[code] ?? code.charAt(0) + code.slice(1).toLowerCase().replaceAll("_", " ");
}
