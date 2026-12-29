import { managesAllSchools } from "@/lib/access";
import { useAuth } from "@/lib/auth";
import { OrgDashboardPage } from "@/pages/org/OrgDashboardPage";
import { OrgOverviewPage } from "@/pages/org/OrgOverviewPage";

export function OrgHomePage() {
  const { user } = useAuth();
  return managesAllSchools(user) ? <OrgOverviewPage /> : <OrgDashboardPage />;
}
