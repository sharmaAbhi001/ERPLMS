import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Building2, LayoutDashboard, Lock, type LucideIcon } from "lucide-react";
import { AppShell, type ShellNavItem } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { PageEmpty } from "@/components/page-empty";
import { useAuth } from "@/lib/auth";
import { apiGet } from "@/lib/api";
import { canReachOrg, checkAccess, portalHome, portalOf, type Audience, type Portal } from "@/lib/access";
import type { NavGroup } from "@/lib/modules";
import type { PortalContext, SessionCtx } from "@/pages/session/session-ctx";

/**
 * One page in a personal portal. Same three gates as the workspace (plan module,
 * audience, permission); `when` adds a portal-specific rule such as "teachers only".
 */
export type PortalNavItem = {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Plan module the page needs; "CORE" for always-on pages. */
  module: string;
  permission?: string | string[];
  group?: NavGroup;
  /** Shown in the phone tab bar. */
  mobile?: boolean;
  when?: (ctx: PortalContext) => boolean;
  /** Extra route paths (below `path`) that belong to this item, e.g. "students/:id". */
  match?: RegExp;
};

const AUDIENCE: Record<Portal, Audience> = { student: "student", parent: "parent", staff: "staff" };

function LoadingShell() {
  return (
    <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Loading your portal…</div>
  );
}

export function PortalLayout({ portal, items }: { portal: Portal; items: PortalNavItem[] }) {
  const { user, setSessionContext } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [ctx, setCtx] = useState<PortalContext | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modules, setModules] = useState<string[] | null>(null);
  const base = `/${portal}`;
  const schoolId = user?.schoolId ?? null;

  useEffect(() => {
    if (!schoolId) return;
    apiGet<PortalContext>(`/me/context?schoolId=${schoolId}`)
      .then(setCtx)
      .catch((e: Error) => setError(e.message));
    apiGet<{ modules: string[] }>(`/entitlements/me?schoolId=${schoolId}`)
      .then((d) => setModules(d.modules))
      .catch(() => setModules([]));
  }, [schoolId]);

  // Put the year into the token so year-scoped APIs see it.
  const yearId = ctx?.academicYear?.id ?? null;
  useEffect(() => {
    if (!yearId || !user || user.academicYearId === yearId) return;
    void setSessionContext(yearId, schoolId).catch(() => undefined);
  }, [yearId, user, schoolId, setSessionContext]);

  const visible = useMemo(() => {
    if (!user) return [] as Array<PortalNavItem & { locked: boolean }>;
    return items
      .filter((item) => !ctx || !item.when || item.when(ctx))
      .map((item) => {
        const access = checkAccess(
          { code: item.module, permission: item.permission, audience: [AUDIENCE[portal]] },
          user,
          modules,
        );
        return access === "denied" ? null : { ...item, locked: access === "locked" };
      })
      .filter((x): x is PortalNavItem & { locked: boolean } => x != null);
  }, [items, ctx, user, modules, portal]);

  const nav: ShellNavItem[] = useMemo(
    () =>
      visible.map((item) => ({
        to: `${base}/${item.path}`,
        label: portal === "staff" ? item.label : t(`family.nav.${item.path}`, { defaultValue: item.label }),
        icon: item.icon,
        group: item.group,
        locked: item.locked,
        end: item.path === "home",
      })),
    [visible, base, portal, t],
  );
  const mobileNav = useMemo(
    () => nav.filter((n, i) => visible[i].mobile && !n.locked).slice(0, 5),
    [nav, visible],
  );

  if (!user) return <Navigate to="/login" replace />;
  const own = portalOf(user);
  if (own !== portal) {
    // Each person lives in exactly one portal; admins have the workspace.
    if (own) return <Navigate to={portalHome(own)} replace />;
    return <Navigate to="/" replace />;
  }
  if (!schoolId) {
    return <PageEmpty icon={Lock} title="No school linked" description="Your account is not linked to a school yet." />;
  }

  const rest = location.pathname.slice(base.length + 1);
  const current = items.find(
    (i) => rest === i.path || rest.startsWith(`${i.path}/`) || (i.match ? i.match.test(rest) : false),
  );
  const currentVisible = current ? visible.find((v) => v.path === current.path) : undefined;
  if (ctx && modules && current && !currentVisible) {
    return <Navigate to={`${base}/home`} replace />;
  }

  const orgButton = canReachOrg(user) ? (
    <Button variant="outline" size="sm" onClick={() => navigate("/org")} className="gap-1.5 border-frame-control-border bg-frame-control text-frame-control-text dark:border-frame-control-border dark:bg-frame-control">
      <Building2 data-icon="inline-start" />
      <span className="hidden md:inline">Organisation</span>
    </Button>
  ) : null;

  const outlet: SessionCtx | null =
    ctx && yearId ? { schoolId, academicYearId: yearId, base, portal: ctx } : null;

  return (
    <AppShell
      brand={ctx?.school?.schoolName ?? user.school?.schoolName ?? "School"}
      subtitle={`${t(`portal.${portal}`)}${ctx?.academicYear ? ` ${ctx.academicYear.academicYear}` : ""}`}
      nav={nav}
      mobileNav={mobileNav}
      extraHeader={orgButton}
    >
      {error ? (
        <PageEmpty icon={LayoutDashboard} title="Could not open your portal" description={error} />
      ) : !ctx || !modules ? (
        <LoadingShell />
      ) : !outlet ? (
        <PageEmpty
          icon={LayoutDashboard}
          title="No academic year yet"
          description="Your school has not opened an academic year for you. Please check back later."
        />
      ) : currentVisible?.locked ? (
        <PageEmpty
          icon={Lock}
          title="Not included in your school's plan"
          description="Ask your school office to enable this module."
          action={
            <Button variant="outline" onClick={() => navigate(`${base}/home`)}>
              Go to home
            </Button>
          }
        />
      ) : (
        <Outlet context={outlet} />
      )}
    </AppShell>
  );
}
