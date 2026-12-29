import type { ReactNode } from "react";
import { CalendarCheck, CreditCard, FileBadge, IndianRupee, LayoutDashboard, School, ScrollText, Shield, Users } from "lucide-react";
import { HeaderSelect, PortalShell, type PortalMenuGroup } from "@/components/portal/portal-shell";
import { useAuth } from "@/lib/auth";
import { OrgScopeProvider, useOrgScope } from "@/lib/org-scope";

export function OrgShell({ children }: { children: ReactNode }) {
  return (
    <OrgScopeProvider>
      <Frame>{children}</Frame>
    </OrgScopeProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { user, hasPermission } = useAuth();
  const { schools, years, schoolId, year, setSchool, setYear, link } = useOrgScope();
  const any = (...codes: string[]) => codes.some((c) => hasPermission(c));

  const menu: PortalMenuGroup[] = [
    {
      items: [
        { to: "/org", label: "Overview", icon: LayoutDashboard, exact: true },
        { to: "/org/schools", label: "Schools", icon: School },
      ],
    },
    {
      label: "Compare schools",
      items: [
        { to: "/org/fees", label: "Fees", icon: IndianRupee },
        { to: "/org/attendance", label: "Attendance", icon: CalendarCheck },
        { to: "/org/exams", label: "Exams", icon: FileBadge },
      ],
    },
    {
      label: "Manage",
      items: [
        ...(any("org.staff.read", "org.staff.manage")
          ? [{ to: "/org/staff", label: "Staff", icon: Users, also: ["/org/users"] }]
          : []),
        ...(any("org.rbac.read", "org.roles.configure")
          ? [{ to: "/org/rbac", label: "Roles and permissions", icon: Shield }]
          : []),
        { to: "/org/plan", label: "Plan and billing", icon: CreditCard },
        ...(any("org.staff.read") ? [{ to: "/org/activity", label: "Activity record", icon: ScrollText }] : []),
      ],
    },
  ];

  return (
    <PortalShell
      brand={user?.organization?.name ?? "Your organization"}
      subtitle="All schools"
      menu={menu}
      linkTo={link}
      controls={
        <>
          <HeaderSelect
            label="Showing"
            className="flex-1 lg:w-72 lg:flex-none"
            value={schoolId ? String(schoolId) : ""}
            onChange={(v) => setSchool(v ? Number(v) : null)}
            options={[{ value: "", label: "All schools" }, ...schools.map((s) => ({ value: String(s.id), label: s.name }))]}
          />
          <HeaderSelect
            label="Year"
            className="shrink-0"
            value={year ?? ""}
            onChange={(v) => setYear(v || null)}
            options={[{ value: "", label: "Current" }, ...years.map((y) => ({ value: y, label: y }))]}
          />
        </>
      }
    >
      {children}
    </PortalShell>
  );
}
