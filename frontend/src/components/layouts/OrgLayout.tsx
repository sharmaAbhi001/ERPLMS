import { Navigate, Outlet } from "react-router-dom";
import { AppShell } from "@/components/app-shell";
import { OrgShell } from "@/components/layouts/OrgShell";
import { useAuth } from "@/lib/auth";
import { iconForHref } from "@/lib/nav-icons";
import { managesAllSchools, portalHome, portalOf } from "@/lib/access";

export function OrgLayout() {
  const { user, hasPermission } = useAuth();
  const schoolScoped = user?.accessLevel === "SCHOOL" || Boolean(user?.schoolId);
  const nav = [
    { to: "/org", label: "Today", end: true, show: true },
    { to: "/org/schools", label: "Schools", end: true, show: true },
    {
      to: "/org/schools/new",
      label: "Add school",
      show: !schoolScoped && hasPermission("org.schools.create"),
    },
    {
      to: "/org/users",
      label: "People",
      show:
        hasPermission("org.staff.read") ||
        hasPermission("org.staff.manage") ||
        hasPermission("school.staff.read"),
    },
    {
      to: "/org/staff",
      label: "Staff & roles",
      show:
        hasPermission("org.staff.read") ||
        hasPermission("org.staff.manage") ||
        hasPermission("school.staff.read"),
    },
    {
      to: "/org/plan",
      label: "Plan",
      show: hasPermission("org.schools.read"),
    },
    {
      to: "/org/rbac",
      label: "Permissions",
      show:
        !schoolScoped &&
        (hasPermission("org.rbac.read") ||
          hasPermission("org.rbac.manage") ||
          hasPermission("org.roles.configure")),
    },
  ]
    .filter((l) => l.show)
    .map(({ to, label, end }) => ({ to, label, end, icon: iconForHref(to) }));

  // Students, guardians, teachers and staff live in their own portal, never the org area.
  const ownPortal = portalOf(user);
  if (ownPortal) return <Navigate to={portalHome(ownPortal)} replace />;

  if (managesAllSchools(user)) {
    return (
      <OrgShell>
        <Outlet />
      </OrgShell>
    );
  }

  // School admins and coordinators open their one school here in the standard workspace look.
  return (
    <AppShell
      brand={user?.organization?.name ?? "Organization"}
      subtitle={schoolScoped ? "School portal" : "Organization"}
      nav={nav}
    >
      <Outlet />
    </AppShell>
  );
}
