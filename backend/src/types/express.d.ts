import type { Request } from "express";
import type { AccessLevel } from "../common/rbac";

export type AuthUser = {
  id: number;
  emailId: string;
  accessLevel: AccessLevel;
  organizationId: number | null;
  schoolId: number | null;
  academicYearId: number | null;
  roleCodes: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  membershipType: "OWNER" | "STAFF" | null;
  memberSchoolId: number | null;
  sessionId?: number;
};

export type AuthedRequest = Request & {
  user?: AuthUser;
  accessContext?: {
    organizationId?: number;
    schoolId?: number;
    academicYearId?: number;
  };
};

declare global {
  namespace Express {
    interface Request {
      /** The exact bytes received, kept only for payment webhooks. */
      rawBody?: Buffer;
      user?: AuthUser;
      accessContext?: {
        organizationId?: number;
        schoolId?: number;
        academicYearId?: number;
      };
    }
  }
}

export {};
