export type ParentForm = {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  password: string;
  relationship: "FATHER" | "MOTHER" | "GUARDIAN" | "OTHER";
  isPrimary: boolean;
};

export type StudentEnrollment = {
  id: number;
  rollNumber: string;
  status: string;
  admissionDate?: string;
  notes?: string | null;
  class: { id: number; className: string };
  section?: { id: number; sectionName: string } | null;
  academicYear?: { academicYear: string; id: number };
};

export type ParentLink = {
  relationship: string;
  isPrimary: boolean;
  parent: {
    firstName: string;
    lastName: string;
    email: string;
    phoneNumber?: string;
    user?: { id: number; emailId: string; isActive: boolean } | null;
  };
};

export type StudentRow = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  gender?: string;
  dateOfBirth?: string;
  user?: { id: number; emailId: string; isActive?: boolean } | null;
  enrollments: StudentEnrollment[];
  parentStudents?: ParentLink[];
};

export type ClassOption = {
  id: number;
  className: string;
  sections: Array<{ id: number; sectionName: string }>;
};

export type SessionOption = {
  id: number;
  academicYear: string;
  academicYearCode: string;
};

export const EMPTY_PARENT: ParentForm = {
  firstName: "",
  lastName: "",
  email: "",
  phoneNumber: "",
  password: "",
  relationship: "GUARDIAN",
  isPrimary: true,
};

export const EMPTY_ADMIT = {
  firstName: "",
  lastName: "",
  email: "",
  password: "",
  phoneNumber: "",
  gender: "Male",
  dateOfBirth: "2012-01-01",
  classId: "",
  sectionId: "",
  rollNumber: "",
};

export function sessionEnrollment(
  student: StudentRow,
  academicYearId: number,
): StudentEnrollment | undefined {
  return student.enrollments.find((e) => e.academicYear?.id === academicYearId);
}

export function primaryGuardianLabel(student: StudentRow): string {
  const links = student.parentStudents ?? [];
  if (!links.length) return "—";
  const primary = links.find((p) => p.isPrimary) ?? links[0];
  return `${primary.parent.firstName} ${primary.parent.lastName}`;
}
