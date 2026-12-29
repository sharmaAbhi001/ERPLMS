import { Navigate, useParams } from "react-router-dom";
import { managesAllSchools } from "@/lib/access";
import { useAuth } from "@/lib/auth";
import { CreateSchoolPage } from "@/pages/org/CreateSchoolPage";
import { OrgDashboardPage } from "@/pages/org/OrgDashboardPage";
import { OrgOverviewPage } from "@/pages/org/OrgOverviewPage";
import { OrgSchoolListPage } from "@/pages/org/OrgSchoolListPage";
import { OrgSchoolPage } from "@/pages/org/OrgSchoolPage";
import { OrgSchoolsPage } from "@/pages/org/OrgSchoolsPage";
import { OrgUsersPage } from "@/pages/org/OrgUsersPage";
import { SchoolSessionsPage } from "@/pages/org/SchoolSessionsPage";

/*
 * Owners compare many schools; school admins and Super Admin reach the same addresses
 * without the organization's figures, so they get the simpler pages.
 */
export function OrgHomePage() {
  const { user } = useAuth();
  return managesAllSchools(user) ? <OrgOverviewPage /> : <OrgDashboardPage />;
}

export function OrgSchoolsRoute() {
  const { user } = useAuth();
  return managesAllSchools(user) ? <OrgSchoolListPage /> : <OrgSchoolsPage />;
}

export function OrgAddSchoolRoute() {
  const { user } = useAuth();
  return managesAllSchools(user) ? <CreateSchoolPage /> : <Navigate to="/org/schools" replace />;
}

export function OrgSchoolRoute() {
  const { user } = useAuth();
  const { schoolId } = useParams();
  return managesAllSchools(user) ? <OrgSchoolPage key={schoolId} /> : <SchoolSessionsPage />;
}

/** The owner's Staff page lists people too, so the older list is only for school admins. */
export function OrgUsersRoute() {
  const { user } = useAuth();
  return managesAllSchools(user) ? <Navigate to="/org/staff" replace /> : <OrgUsersPage />;
}
