import { Outlet, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeftRight, Building2, Lock } from "lucide-react";
import { AppShell, type ShellNavItem } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/lib/auth";
import { apiGet } from "@/lib/api";
import { MODULE_NAV, navItemForSessionPath, type ModuleNavItem } from "@/lib/modules";
import { audienceOf, canReachOrg, checkAccess, homePathFor, portalHome, portalOf } from "@/lib/access";
import { PageEmpty } from "@/components/page-empty";
import { iconForSessionPath } from "@/lib/nav-icons";

export function SessionLayout() {
  const { schoolId, academicYearId } = useParams();
  const { user, setSessionContext } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [meta, setMeta] = useState<{ schoolName?: string; academicYear?: string; status?: string }>({});
  const [modules, setModules] = useState<string[] | null>(null);
  const audience = audienceOf(user);
  const isPortalUser = audience !== "staff";

  useEffect(() => {
    const yearId = Number(academicYearId);
    if (!yearId || !user) return;
    if (user.academicYearId === yearId) return;
    void setSessionContext(yearId, schoolId ? Number(schoolId) : undefined).catch(() => undefined);
  }, [academicYearId, schoolId, user, setSessionContext]);

  useEffect(() => {
    if (!academicYearId) return;
    // Students and parents cannot read the academics module -- that is a staff
    // surface -- so the shell header comes from their own portal endpoint instead.
    const path = isPortalUser
      ? `/portal/session?academicYearId=${academicYearId}`
      : `/academics/sessions/${academicYearId}`;
    apiGet<{ academicYear: string; status: string; school: { schoolName: string } }>(path)
      .then((s) =>
        setMeta({
          schoolName: s.school.schoolName,
          academicYear: s.academicYear,
          status: s.status,
        }),
      )
      // Roles without academics.read (e.g. an accountant) still get the names from
      // their own context, which any signed-in member can read.
      .catch(() =>
        apiGet<{
          school: { schoolName: string } | null;
          academicYear: { id: number; academicYear: string; status: string } | null;
        }>(`/me/context?schoolId=${schoolId}`).then((c) =>
          setMeta({
            schoolName: c.school?.schoolName,
            academicYear: c.academicYear?.id === Number(academicYearId) ? c.academicYear.academicYear : undefined,
            status: c.academicYear?.id === Number(academicYearId) ? c.academicYear.status : undefined,
          }),
        ),
      )
      .catch(() => undefined);
  }, [academicYearId, isPortalUser, schoolId]);

  useEffect(() => {
    if (!schoolId) return;
    apiGet<{ modules: string[] }>(`/entitlements/me?schoolId=${schoolId}`)
      .then((d) => setModules(d.modules))
      .catch(() => setModules([]));
  }, [schoolId]);

  const base = `/s/${schoolId}/a/${academicYearId}`;
  const sessionRest = location.pathname.split("/").slice(5).join("/");
  const routeItem = navItemForSessionPath(sessionRest);
  const routeAccess = routeItem ? checkAccess(routeItem, user, modules) : "ok";
  const nav = useMemo(() => {
    const toShell = (item: ModuleNavItem): ShellNavItem | null => {
      const access = checkAccess(item, user, modules);
      if (access === "denied") return null;
      const children = item.children
        ?.map(toShell)
        .filter((child): child is ShellNavItem => child != null);
      return {
        to: `${base}/${item.path}`,
        label: t(item.labelKey),
        end: item.end,
        locked: access === "locked",
        icon: iconForSessionPath(item.path),
        group: item.group,
        children: children?.length ? children : undefined,
      };
    };
    return MODULE_NAV.map(toShell).filter((item): item is ShellNavItem => item != null);
  }, [base, user, modules, t]);

  // The phone tab bar holds the few destinations each audience actually returns to.
  // Families get their own portal surfaces; staff get the daily register work.
  const mobileNav = useMemo(() => {
    const wanted = isPortalUser
      ? [
          audience === "parent" ? "portal/parent" : "portal/student",
          "my-results",
          "my-fees",
          "notices",
        ]
      : ["dashboard", "students", "attendance", "fees"];
    const byPath = new Map<string, ShellNavItem>();
    const index = (items: ShellNavItem[]) => {
      for (const item of items) {
        byPath.set(item.to, item);
        if (item.children) index(item.children);
      }
    };
    index(nav);
    return wanted
      .map((path) => byPath.get(`${base}/${path}`))
      .filter((item): item is ShellNavItem => item != null && !item.locked);
  }, [nav, base, isPortalUser, audience]);

  // Students, guardians, teachers and staff have their own portal; the workspace is for admins.
  const ownPortal = portalOf(user);
  if (ownPortal) return <Navigate to={portalHome(ownPortal)} replace />;

  // Route guard: same rules as the sidebar, so a hidden page can't be opened by URL.
  if (user && routeAccess === "denied") {
    return <Navigate to={`${base}/${homePathFor(user)}`} replace />;
  }

  // The year picker (/org/schools/:id) lists years, which needs academics.read.
  const canPickYear =
    !!user &&
    (user.isSuperAdmin ||
      user.permissions.includes("org.schools.read") ||
      user.permissions.includes("school.academics.read"));

  const orgButton = canReachOrg(user) ? (
    <Button variant="outline" size="sm" onClick={() => navigate("/org")} className="gap-1.5 border-frame-control-border bg-frame-control text-frame-control-text dark:border-frame-control-border dark:bg-frame-control">
      <Building2 data-icon="inline-start" />
      <span className="hidden md:inline">Organisation</span>
    </Button>
  ) : null;

  return (
    <AppShell
      brand={meta.schoolName ?? "School"}
      subtitle={meta.academicYear ? `Academic year ${meta.academicYear}` : "School workspace"}
      nav={nav}
      mobileNav={mobileNav}
      extraHeader={
        <>
        {orgButton}
        {canPickYear ? (
        <Tooltip>
          <TooltipTrigger
            render={<Button variant="ghost" size="icon" className="hidden sm:inline-flex" />}
            onClick={() => navigate(`/org/schools/${schoolId}`)}
            aria-label={t("app.changeYear")}
          >
            <ArrowLeftRight />
          </TooltipTrigger>
          <TooltipContent>{t("app.changeYear")}</TooltipContent>
        </Tooltip>
        ) : null}
        </>
      }
    >
      {routeAccess === "locked" ? (
        <PageEmpty
          icon={Lock}
          title="Not included in your plan"
          description={
            canReachOrg(user)
              ? "This module isn't part of the organisation's current plan. Upgrade the plan to unlock it."
              : "This module isn't part of your school's plan. Ask your administrator to enable it."
          }
          action={
            canReachOrg(user) ? (
              <Button onClick={() => navigate("/org/plan")}>View plans</Button>
            ) : (
              <Button variant="outline" onClick={() => navigate(`${base}/${homePathFor(user)}`)}>
                Go to home
              </Button>
            )
          }
        />
      ) : (
        <Outlet context={{ schoolId: Number(schoolId), academicYearId: Number(academicYearId) }} />
      )}
    </AppShell>
  );
}
