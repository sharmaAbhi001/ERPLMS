export type SessionCtx = {
  schoolId: number;
  academicYearId: number;
  /** URL prefix of the area the page is rendered in, e.g. "/s/1/a/2" or "/staff". */
  base?: string;
  /** Set inside the personal portals (/student, /parent, /staff). */
  portal?: PortalContext;
};

export type PortalChild = {
  studentId: number;
  name: string;
  className: string | null;
  enrollmentId: number | null;
};

/** `/me/context`: who the signed-in person is in this school. */
export type PortalContext = {
  school: { id: number; schoolName: string } | null;
  academicYear: { id: number; academicYear: string; status: string } | null;
  kind: "student" | "parent" | "teacher" | "staff";
  displayName: string | null;
  designation: string | null;
  isTeacher: boolean;
  employeeId: number | null;
  children: PortalChild[];
};
