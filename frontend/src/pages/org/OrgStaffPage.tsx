import { Link } from "react-router-dom";
import { useEffect, useState, type FormEvent } from "react";
import { apiGet, apiPost, apiPatch, ApiError, parseZodFieldErrors } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";

type Member = {
  id: number;
  membershipType: string;
  schoolId?: number | null;
  user: {
    id: number;
    emailId: string;
    isActive: boolean;
    schoolId?: number | null;
    roles: Array<{ role: { roleCode: string; roleName: string } }>;
    staff?: { firstName: string; lastName: string; designation: string } | null;
    schoolCreatorProfile?: { firstName: string; lastName: string } | null;
  };
  school?: { schoolName: string } | null;
};

type Role = { id: number; roleCode: string; roleName: string };
type School = { id: number; schoolName: string };

type StaffForm = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  designation: string;
  roleCode: string;
  schoolId: string;
};

const ORG_ROLE_CODES = ["ORG_STAFF", "ORG_ADMIN"];
const SCHOOL_ROLE_CODES = [
  "SCHOOL_ADMIN",
  "ACADEMIC_COORDINATOR",
  "TEACHER",
  "ACCOUNTANT",
  "HR_MANAGER",
  "RECEPTIONIST",
  "LIBRARIAN",
  "STAFF",
];

const FIELD_LABELS: Record<keyof StaffForm, string> = {
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  password: "Password",
  phoneNumber: "Phone",
  designation: "Designation",
  schoolId: "School scope",
  roleCode: "Role",
};

const EMPTY_FORM: StaffForm = {
  email: "",
  password: "",
  firstName: "",
  lastName: "",
  phoneNumber: "",
  designation: "Staff",
  roleCode: "ORG_STAFF",
  schoolId: "",
};

function summarizeFieldErrors(fields: Record<string, string>): string {
  const parts = Object.entries(fields)
    .filter(([key]) => key !== "_summaryExtra")
    .map(([key, message]) => {
      const label = FIELD_LABELS[key as keyof StaffForm] ?? key;
      return `${label}: ${message}`;
    });
  if (fields._summaryExtra) parts.push(fields._summaryExtra);
  return parts.join(" · ");
}

export function OrgStaffPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<StaffForm>(EMPTY_FORM);

  function setField<K extends keyof StaffForm>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function loadRoles(schoolId: string) {
    const path = schoolId
      ? `/rbac/assignable-roles?schoolId=${schoolId}`
      : "/rbac/assignable-roles";
    const r = await apiGet<Role[]>(path);
    setRoles(r);
    if (r[0] && !r.some((x) => x.roleCode === form.roleCode)) {
      setForm((f) => ({ ...f, roleCode: r[0].roleCode }));
    }
  }

  async function load() {
    const [m, s] = await Promise.all([
      apiGet<Member[]>("/organizations/members"),
      apiGet<School[]>("/schools"),
    ]);
    setMembers(m);
    setSchools(s);
    await loadRoles(form.schoolId);
  }

  useEffect(() => {
    void load().catch(() => undefined);
  }, []);

  useEffect(() => {
    void loadRoles(form.schoolId).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.schoolId]);

  async function createStaff(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    try {
      const schoolRole = SCHOOL_ROLE_CODES.includes(form.roleCode);
      if (schoolRole && !form.schoolId) {
        const msg = "Select a school for school-scoped roles";
        setFieldErrors({ schoolId: msg });
        setError(`School scope: ${msg}`);
        return;
      }
      await apiPost("/organizations/members", {
        email: form.email,
        password: form.password,
        firstName: form.firstName,
        lastName: form.lastName,
        phoneNumber: form.phoneNumber,
        designation: form.designation,
        roleCode: form.roleCode,
        schoolId: form.schoolId ? Number(form.schoolId) : null,
      });
      setForm(EMPTY_FORM);
      setFieldErrors({});
      await load();
    } catch (err) {
      if (err instanceof ApiError) {
        const apiFields = parseZodFieldErrors(err.details);
        const mapped: Record<string, string> = {};
        const unmapped: string[] = [];

        for (const [path, message] of Object.entries(apiFields)) {
          if (path in FIELD_LABELS) {
            if (!mapped[path]) mapped[path] = message;
          } else if (path !== "_root") {
            unmapped.push(`${path}: ${message}`);
          } else {
            unmapped.push(message);
          }
        }

        if (unmapped.length > 0) mapped._summaryExtra = unmapped.join(" · ");
        setFieldErrors(mapped);

        const summary = summarizeFieldErrors(mapped);
        setError(summary || err.message || "Validation failed");
      } else {
        setError("Failed");
      }
    }
  }

  async function changeRole(userId: number, roleCode: string) {
    await apiPatch(`/organizations/members/${userId}/role`, { roleCode });
    await load();
  }

  const roleOptions = form.schoolId
    ? roles.filter((r) => (SCHOOL_ROLE_CODES as string[]).includes(r.roleCode))
    : roles.filter((r) => (ORG_ROLE_CODES as string[]).includes(r.roleCode));

  return (
    <div className="grid gap-4">
      <PageHeader
        icon={PAGE_ICONS.staff}
        title="Staff & roles"
        actions={
          <Button variant="outline" nativeButton={false} render={<Link to="/org/users" />}>
            Everyone with a login
          </Button>
        }
        description="Org-wide or single-school scope. Roles come from org/school matrices (not global templates)."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add staff</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createStaff} className="grid gap-3 md:grid-cols-2">
            <FormField label="First name" error={fieldErrors.firstName}>
              <Input
                required
                value={form.firstName}
                onChange={(e) => setField("firstName", e.target.value)}
              />
            </FormField>
            <FormField label="Last name" error={fieldErrors.lastName}>
              <Input
                required
                value={form.lastName}
                onChange={(e) => setField("lastName", e.target.value)}
              />
            </FormField>
            <FormField label="Email" error={fieldErrors.email}>
              <Input
                required
                type="email"
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
              />
            </FormField>
            <FormField label="Password" error={fieldErrors.password}>
              <PasswordInput
                required
                value={form.password}
                onChange={(e) => setField("password", e.target.value)}
                autoComplete="new-password"
              />
            </FormField>
            <FormField label="Phone" error={fieldErrors.phoneNumber}>
              <Input
                required
                value={form.phoneNumber}
                onChange={(e) => setField("phoneNumber", e.target.value)}
              />
            </FormField>
            <FormField label="Designation" error={fieldErrors.designation}>
              <Input
                required
                value={form.designation}
                onChange={(e) => setField("designation", e.target.value)}
              />
            </FormField>
            <FormField label="School scope" error={fieldErrors.schoolId}>
              <NativeSelect
                className="w-full"
                value={form.schoolId}
                onChange={(e) => {
                  const schoolId = e.target.value;
                  setForm((f) => ({
                    ...f,
                    schoolId,
                    roleCode: schoolId ? "SCHOOL_ADMIN" : "ORG_STAFF",
                  }));
                  setFieldErrors((prev) => {
                    if (!prev.schoolId && !prev.roleCode) return prev;
                    const next = { ...prev };
                    delete next.schoolId;
                    delete next.roleCode;
                    return next;
                  });
                }}
              >
                <option value="">Org-wide</option>
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.schoolName}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Role" error={fieldErrors.roleCode}>
              <NativeSelect
                className="w-full"
                value={form.roleCode}
                onChange={(e) => setField("roleCode", e.target.value)}
              >
                {(roleOptions.length ? roleOptions : roles).map((r) => (
                  <option key={r.id} value={r.roleCode}>
                    {r.roleName}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            {error ? (
              <div className="md:col-span-2 space-y-1 rounded-lg border border-destructive/40 bg-destructive-soft px-3 py-2 text-sm text-destructive">
                <p className="font-medium">Validation failed</p>
                <p className="text-xs leading-relaxed">{error}</p>
              </div>
            ) : null}
            <div className="md:col-span-2">
              <Button type="submit">Create staff</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-3">
        {members.map((m) => {
          const name =
            m.user.staff
              ? `${m.user.staff.firstName} ${m.user.staff.lastName}`
              : m.user.schoolCreatorProfile
                ? `${m.user.schoolCreatorProfile.firstName} ${m.user.schoolCreatorProfile.lastName}`
                : m.user.emailId;
          const role = m.user.roles[0]?.role;
          const schoolBound = m.user.schoolId ?? m.schoolId;
          return (
            <Card key={m.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-medium">{name}</p>
                  <p className="text-sm text-muted-foreground">
                    {m.user.emailId}
                    {m.school ? ` · ${m.school.schoolName}` : schoolBound ? ` · school #${schoolBound}` : " · Org-wide"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{m.membershipType}</Badge>
                  {m.membershipType === "OWNER" ? (
                    <Badge variant="secondary">{role?.roleName ?? "Owner"}</Badge>
                  ) : (
                    <MemberRoleSelect
                      member={m}
                      current={role?.roleCode ?? "ORG_STAFF"}
                      onChange={(code) => void changeRole(m.user.id, code)}
                    />
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function MemberRoleSelect({
  member,
  current,
  onChange,
}: {
  member: Member;
  current: string;
  onChange: (code: string) => void;
}) {
  const [options, setOptions] = useState<Role[]>([]);
  const schoolId = member.user.schoolId ?? member.schoolId;

  useEffect(() => {
    const path = schoolId
      ? `/rbac/assignable-roles?schoolId=${schoolId}`
      : "/rbac/assignable-roles";
    apiGet<Role[]>(path).then(setOptions).catch(() => setOptions([]));
  }, [schoolId]);

  return (
    <NativeSelect className="w-full" value={current} onChange={(e) => onChange(e.target.value)}>
      {options.map((r) => (
        <option key={r.id} value={r.roleCode}>
          {r.roleName}
        </option>
      ))}
    </NativeSelect>
  );
}
