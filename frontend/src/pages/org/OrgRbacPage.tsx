import { useEffect, useMemo, useState } from "react";
import { apiGet, apiPut, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Shield } from "lucide-react";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth";

type Permission = {
  id: number;
  permissionCode: string;
  permissionName: string;
  module: string;
  action: string;
  scopeLevel: string;
};

type RoleRow = {
  id: number;
  roleCode: string;
  roleName: string;
  appliesToSchoolDefaults: boolean;
  rolePermissions: Array<{ permission: Permission }>;
};

type School = { id: number; schoolName: string };

export function OrgRbacPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"org" | "school">("org");
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [orgRoles, setOrgRoles] = useState<RoleRow[]>([]);
  const [schoolRoles, setSchoolRoles] = useState<RoleRow[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEdit = hasPermission("org.rbac.manage") || hasPermission("org.roles.configure") || hasPermission("school.rbac.manage");

  const roles = tab === "org" ? orgRoles : schoolRoles;
  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? null;

  const modules = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of permissions) {
      const list = map.get(p.module) ?? [];
      list.push(p);
      map.set(p.module, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [permissions]);

  async function loadBase() {
    const [perms, oroles, sch] = await Promise.all([
      apiGet<Permission[]>("/rbac/permissions"),
      apiGet<RoleRow[]>("/rbac/org-roles"),
      apiGet<School[]>("/schools"),
    ]);
    setPermissions(perms);
    setOrgRoles(oroles);
    setSchools(sch);
    if (!selectedRoleId && oroles[0]) setSelectedRoleId(oroles[0].id);
  }

  async function loadSchoolRoles(id: number) {
    const data = await apiGet<RoleRow[]>(`/rbac/schools/${id}/roles`);
    setSchoolRoles(data);
    if (data[0]) setSelectedRoleId(data[0].id);
  }

  useEffect(() => {
    void loadBase().catch((err) =>
      setError(err instanceof ApiError ? err.message : "Failed to load RBAC"),
    );
  }, []);

  useEffect(() => {
    if (!selectedRole) {
      setChecked(new Set());
      return;
    }
    setChecked(
      new Set(selectedRole.rolePermissions.map((rp) => rp.permission.permissionCode)),
    );
  }, [selectedRoleId, selectedRole?.id, roles]);

  function toggle(code: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  async function save() {
    if (!selectedRole) return;
    setError(null);
    setMessage(null);
    try {
      const codes = Array.from(checked);
      if (tab === "org") {
        await apiPut(`/rbac/org-roles/${selectedRole.id}/permissions`, {
          permissionCodes: codes,
        });
        await loadBase();
        setMessage("Organization role updated. New schools will use default matrix where tagged.");
      } else {
        if (!schoolId) return;
        await apiPut(`/rbac/schools/${schoolId}/roles/${selectedRole.id}/permissions`, {
          permissionCodes: codes,
        });
        await loadSchoolRoles(Number(schoolId));
        setMessage("School role matrix updated.");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Save failed");
    }
  }

  return (
    <div className="grid gap-4">
      <PageHeader
        icon={PAGE_ICONS.shield}
        title="Roles & permissions"
        description="Global permission catalog · org defaults for new schools · per-school tweaks after creation."
      />

      <div className="flex flex-wrap gap-2">
        <Button
          variant={tab === "org" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setTab("org");
            if (orgRoles[0]) setSelectedRoleId(orgRoles[0].id);
          }}
        >
          Org defaults
        </Button>
        <Button
          variant={tab === "school" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("school")}
        >
          Per school
        </Button>
      </div>

      {tab === "school" ? (
        <FieldSchool
          schools={schools}
          schoolId={schoolId}
          onChange={async (id) => {
            setSchoolId(id);
            if (id) await loadSchoolRoles(Number(id));
            else setSchoolRoles([]);
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Roles with badge <Badge variant="secondary">School default</Badge> are cloned when you create a new school. Editing defaults does not overwrite existing schools.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Roles</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoleId(r.id)}
                className={`rounded-md border px-3 py-2 text-left text-sm ${
                  selectedRoleId === r.id ? "border-primary bg-primary/5" : "border-border"
                }`}
              >
                <div className="font-medium">{r.roleName}</div>
                <div className="text-xs text-muted-foreground">{r.roleCode}</div>
                {r.appliesToSchoolDefaults ? (
                  <Badge variant="secondary" className="mt-1">
                    School default
                  </Badge>
                ) : null}
              </button>
            ))}
            {!roles.length ? (
              <PageEmpty
                icon={Shield}
                title={tab === "school" ? "Select a school." : "No org roles yet."}
              />
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle className="text-base">
              {selectedRole ? selectedRole.roleName : "Select a role"}
            </CardTitle>
            {canEdit && selectedRole ? (
              <Button size="sm" onClick={() => void save()}>
                Save permissions
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-6">
            {message ? <p className="text-sm text-success-foreground">{message}</p> : null}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {modules.map(([module, perms]) => (
              <div key={module}>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {module}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {perms.map((p) => (
                    <label
                      key={p.permissionCode}
                      className="flex items-start gap-2 rounded-md border border-border/70 px-2 py-1.5 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="mt-1"
                        disabled={!canEdit || !selectedRole}
                        checked={checked.has(p.permissionCode)}
                        onChange={() => toggle(p.permissionCode)}
                      />
                      <span>
                        <span className="font-medium">{p.permissionName}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {p.permissionCode} · {p.scopeLevel}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function FieldSchool({
  schools,
  schoolId,
  onChange,
}: {
  schools: School[];
  schoolId: string;
  onChange: (id: string) => void | Promise<void>;
}) {
  return (
    <div className="max-w-sm">
      <FormField label="School">
        <NativeSelect
          className="w-full"
          value={schoolId}
          onChange={(e) => void onChange(e.target.value)}
        >
          <option value="">Select school</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.schoolName}
            </option>
          ))}
        </NativeSelect>
      </FormField>
    </div>
  );
}
