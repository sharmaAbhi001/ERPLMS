import { Outlet } from "react-router-dom";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { iconForHref } from "@/lib/nav-icons";

export function SuperLayout() {
  const { user } = useAuth();
  const nav = [
    { to: "/super", label: "Today", end: true as const },
    { to: "/super/organizations", label: "Organizations" },
    { to: "/super/owners/new", label: "Create owner" },
    { to: "/super/plans", label: "Plans" },
    { to: "/super/billing", label: "Billing" },
    { to: "/super/users", label: "Users" },
    { to: "/super/audit", label: "Activity record" },
  ].map((item) => ({ ...item, icon: iconForHref(item.to) }));

  return (
    <AppShell
      brand="ERPLMS Platform"
      subtitle={user?.emailId}
      nav={nav}
    >
      <Outlet />
    </AppShell>
  );
}
