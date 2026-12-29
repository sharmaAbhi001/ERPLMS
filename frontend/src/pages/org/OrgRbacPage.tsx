import { Fragment, useMemo, useState } from "react";
import { LoadError, LoadingBlock, PageMessage, PortalButton, SectionCard } from "@/components/portal/portal-kit";
import { ReportPage } from "@/components/portal/report-kit";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { apiPut, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useOrgScope } from "@/lib/org-scope";
import { ABILITIES, has, roleAreas, toggle, type Permission } from "@/lib/role-areas";
import { roleName } from "@/lib/roles";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

type Role = { id: number; roleCode: string; roleName: string; appliesToSchoolDefaults: boolean; rolePermissions: Array<{ permission: Permission }> };

const TITLE = "Roles and permissions";

export function OrgRbacPage() {
  const { schoolId, schoolName } = useOrgScope();
  const permissions = useApi<Permission[]>("/rbac/permissions");
  const path = schoolId ? `/rbac/schools/${schoolId}/roles` : "/rbac/org-roles";
  const roles = useApi<Role[]>(path);

  const summary = schoolId
    ? `What each role can do in ${schoolName ?? "this school"}. Other schools stay as they are.`
    : "What each role starts with in schools you add from now on. To change a school you already have, choose it at the top.";
  if (permissions.error || roles.error) {
    return <ReportPage title={TITLE}><LoadError what="the roles" onRetry={() => { permissions.retry(); roles.retry(); }} /></ReportPage>;
  }
  if (!permissions.data || !roles.data) return <ReportPage title={TITLE} summary={summary}><LoadingBlock className="h-[480px]" /></ReportPage>;
  if (!roles.data.length) {
    return <ReportPage title={TITLE}><PageMessage title="No roles here yet" text="Roles are made when a school is added. Ask your ERPLMS contact if this school should have them." /></ReportPage>;
  }
  return <Editor key={path} path={path} roles={roles.data} permissions={permissions.data} summary={summary} />;
}

const codesOf = (role: Role) => new Set(role.rolePermissions.map((rp) => rp.permission.permissionCode));
const same = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((c) => b.has(c));

function Editor({ path, roles: loaded, permissions, summary }: { path: string; roles: Role[]; permissions: Permission[]; summary: string }) {
  const { hasPermission } = useAuth();
  const { schoolId } = useOrgScope();
  const [roles, setRoles] = useState(loaded);
  // School roles first: they are what owners change most.
  const inSchools = roles.filter((r) => schoolId || r.appliesToSchoolDefaults);
  const office = roles.filter((r) => !inSchools.includes(r));
  const [roleId, setRoleId] = useState(inSchools[0]?.id ?? roles[0]!.id);
  const role = roles.find((r) => r.id === roleId) ?? roles[0]!;
  const saved = useMemo(() => codesOf(role), [role]);
  const [draft, setDraft] = useState<{ roleId: number; codes: Set<string> } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = draft?.roleId === role.id ? draft.codes : saved;
  const changed = !same(chosen, saved);
  const owner = role.roleCode === "ORG_OWNER";
  const canEdit = (hasPermission("org.rbac.manage") || hasPermission("org.roles.configure")) && !owner;
  const areas = useMemo(() => roleAreas(permissions, office.includes(role)), [permissions, office, role]);

  function pick(id: number) {
    if (changed && !window.confirm(`Leave without saving your changes to ${roleName(role.roleCode)}?`)) return;
    setDraft(null);
    setError(null);
    setRoleId(id);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const updated = await apiPut<Role>(`${path}/${role.id}/permissions`, { permissionCodes: [...chosen] });
      toast.add({ title: `${roleName(role.roleCode)} saved`, type: "success" });
      setRoles((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      setDraft(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save. Check your internet connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const roleList = (label: string, list: Role[]) =>
    list.length ? (
      <optgroup label={label}>
        {list.map((r) => <option key={r.id} value={r.id}>{roleName(r.roleCode)}</option>)}
      </optgroup>
    ) : null;

  return (
    <ReportPage title={TITLE} summary={summary}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex h-11 items-center gap-3 rounded-[8px] border border-control-border bg-control pl-4 text-sm focus-within:ring-2 focus-within:ring-ring">
          <span className="text-muted-foreground">Role</span>
          <select value={role.id} onChange={(e) => pick(Number(e.target.value))} className="h-full rounded-[8px] bg-control pr-3 font-medium outline-none">
            {roleList("In schools", inSchools)}
            {roleList("Organization office", office)}
          </select>
        </label>
        {canEdit ? (
          <div className="flex items-center gap-3">
            {changed ? <PortalButton onClick={() => setDraft(null)} disabled={saving}>Undo changes</PortalButton> : null}
            <PortalButton main onClick={() => void save()} disabled={!changed || saving}>{saving ? "Saving…" : "Save changes"}</PortalButton>
          </div>
        ) : null}
      </div>
      {error ? <p role="alert" className="rounded-[12px] border bg-destructive-soft px-5 py-4 text-sm text-destructive">{error}</p> : null}
      <SectionCard
        title={`What ${roleName(role.roleCode).toLowerCase()}s can do`}
        note={
          owner
            ? "Owners can do everything. This cannot be changed."
            : "Own means a teacher's classes, a parent's children or a student's own records. People get changes the next time they sign in."
        }
      >
        <Table className="min-w-[640px]">
          <TableHeader>
            <TableRow className="border-t hover:bg-transparent">
              <TableHead className="h-11 bg-transparent pl-5 text-[13px] font-medium tracking-normal normal-case">Part of the app</TableHead>
              {ABILITIES.map((a) => <TableHead key={a.key} className="h-11 w-36 bg-transparent text-center text-[13px] font-medium tracking-normal normal-case">{a.label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {areas.map((area, i) => (
              <Fragment key={area.key}>
                {area.group !== areas[i - 1]?.group ? (
                  <TableRow className="bg-muted hover:bg-muted">
                    <th scope="colgroup" colSpan={ABILITIES.length + 1} className="px-5 py-2.5 text-left text-[13px] font-semibold">{area.group}</th>
                  </TableRow>
                ) : null}
                <TableRow>
                  <TableCell className="pl-5 font-medium">{area.name}</TableCell>
                  {ABILITIES.map((a) => (
                    <TableCell key={a.key} className="p-0 text-center">
                      {area.codes[a.key].length ? (
                        <label className={cn("grid h-11 place-items-center", canEdit && "cursor-pointer")}>
                          <Checkbox
                            className="size-5 border-muted-foreground"
                            aria-label={`${area.name}: ${a.label}`}
                            checked={has(area, a.key, chosen)}
                            disabled={!canEdit || saving}
                            onCheckedChange={() => setDraft({ roleId: role.id, codes: toggle(area, a.key, chosen) })}
                          />
                        </label>
                      ) : null}
                    </TableCell>
                  ))}
                </TableRow>
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </SectionCard>
    </ReportPage>
  );
}
