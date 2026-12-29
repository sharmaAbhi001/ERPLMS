import { useEffect, useState, type FormEvent } from "react";
import { FormDialog, FieldGrid } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { LoadError, LoadingBlock, NumberCard, NumberCards, PortalButton, SectionCard, StatusPill, type PillTone } from "@/components/portal/portal-kit";
import { ReportGate, ReportPage, SchoolReport } from "@/components/portal/report-kit";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { apiPatch, apiPost, ApiError, parseZodFieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { count, plural } from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { roleName } from "@/lib/roles";
import { useApi } from "@/lib/use-api";

type Row = { id: number; name: string; yearId: number | null; teachers: number; others: number; students: number; perTeacher: number | null };
type Report = { schools: Row[]; office: number; totals: { teachers: number; others: number; students: number; perTeacher: number | null } };
type Person = {
  id: number; emailId: string; name: string; isActive: boolean; school?: { id: number; schoolName: string } | null;
  roleCodes: string[]; membershipType: string | null; lastLoginAt: string | null;
};
type People = { items: Person[]; total: number };
type Role = { id: number; roleCode: string };

const SCHOOL_ROLES = ["SCHOOL_ADMIN", "ACADEMIC_COORDINATOR", "TEACHER", "ACCOUNTANT", "HR_MANAGER", "RECEPTIONIST", "LIBRARIAN", "STAFF"];
const OFFICE_ROLES = ["ORG_ADMIN", "ORG_STAFF"];
const PAGE = 20;

export function OrgStaffPage() {
  const { hasPermission } = useAuth();
  const { apiPath, schoolName } = useOrgScope();
  const report = useApi<Report>(apiPath("/org-reports/staff"));
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0);
  const { data } = report;
  if (!data?.schools.length) return <ReportGate title="Staff" report={report} schools={data?.schools} cards={3} />;

  const t = data.totals;
  const canManage = hasPermission("org.staff.manage");
  const refresh = () => {
    report.retry();
    setVersion((n) => n + 1);
  };
  return (
    <ReportPage
      title="Staff"
      summary={`${plural(t.teachers + t.others, "person", "people")} work in ${schoolName ?? "your schools"}${data.office ? `, ${count(data.office)} of them for the organization itself` : ""}.`}
      action={canManage ? <PortalButton main onClick={() => setAdding(true)}>Add a person</PortalButton> : undefined}
    >
      <NumberCards>
        <NumberCard lead label="Teachers" value={count(t.teachers)} note={data.schools.length > 1 ? `In ${plural(data.schools.length, "school")}` : `In ${data.schools[0]!.name}`} />
        <NumberCard label="Other staff" value={count(t.others)} note="Office, accounts, library and helpers" />
        <NumberCard label="Students per teacher" value={t.perTeacher === null ? "–" : count(t.perTeacher)} note={t.perTeacher === null ? "Add teachers to see this" : `${plural(t.students, "student")} in all`} />
      </NumberCards>
      <SchoolReport
        title="Staff by school"
        note="Open a school to assign teachers to classes."
        rows={data.schools}
        open="teachers"
        openLabel="Open teachers"
        totals
        minWidth="min-w-[680px]"
        columns={[
          { label: "Teachers", number: true, cell: (r) => count(r.teachers), total: count(t.teachers) },
          { label: "Other staff", number: true, cell: (r) => count(r.others), total: count(t.others - data.office) },
          { label: "Students", number: true, cell: (r) => count(r.students), total: count(t.students) },
          { label: "Students per teacher", number: true, cell: (r) => (r.perTeacher === null ? "–" : count(r.perTeacher)), total: t.perTeacher === null ? "–" : count(t.perTeacher) },
        ]}
      />
      <PeopleList key={version} canManage={canManage} onChanged={refresh} />
      {adding ? <AddPerson onClose={() => setAdding(false)} onAdded={() => { setAdding(false); refresh(); }} /> : null}
    </ReportPage>
  );
}

function status(p: Person): { label: string; tone: PillTone; note: string } {
  if (!p.isActive) return { label: "Turned off", tone: "neutral", note: "Cannot sign in" };
  if (!p.lastLoginAt) return { label: "Invited", tone: "warning", note: "Has not signed in yet" };
  return { label: "Active", tone: "success", note: `Last signed in ${formatDate(p.lastLoginAt)}` };
}

const head = "h-10 bg-transparent text-[13px] font-medium tracking-normal normal-case";

function PeopleList({ canManage, onChanged }: { canManage: boolean; onChanged: () => void }) {
  const { user } = useAuth();
  const { schoolId } = useOrgScope();
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [managing, setManaging] = useState<Person | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(typed.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [typed]);
  useEffect(() => setPage(1), [schoolId]);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE) });
  if (role) params.set("role", role);
  else params.set("kind", "staff");
  if (query) params.set("q", query);
  if (schoolId) params.set("schoolId", String(schoolId));
  const people = useApi<People>(`/organizations/users?${params}`);
  const total = people.data?.total ?? 0;
  const last = Math.max(1, Math.ceil(total / PAGE));

  if (people.error) return <LoadError what="the people list" onRetry={people.retry} />;
  return (
    <SectionCard title="People" note={people.data ? `${plural(total, "person", "people")}${role ? ` with the role ${roleName(role)}` : query || schoolId ? "" : ", owners included"}` : "Loading…"}>
      <div className="flex flex-wrap gap-3 px-5 pb-4">
        <Input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by name or email" aria-label="Search people by name or email" className="h-11 max-w-sm flex-1 basis-60 rounded-[8px] bg-control" />
        <NativeSelect aria-label="Show role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="w-56 [&_select]:h-11">
          <option value="">All staff</option>
          {["ORG_OWNER", ...OFFICE_ROLES, ...SCHOOL_ROLES, "STUDENT", "PARENT"].map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
        </NativeSelect>
      </div>
      {!people.data ? (
        <LoadingBlock className="mx-5 mb-5 h-64" />
      ) : !people.data.items.length ? (
        <p className="border-t px-5 py-8 text-sm text-muted-foreground">
          {query ? `Nobody's name or email contains "${query}".` : role ? `Nobody has the role ${roleName(role)} here.` : "Nobody has been added yet. Use Add a person to start."}
        </p>
      ) : (
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow className="border-t hover:bg-transparent">
              <TableHead className={`${head} pl-5`}>Name</TableHead>
              <TableHead className={head}>Role</TableHead>
              <TableHead className={head}>School</TableHead>
              <TableHead className={head}>Status</TableHead>
              <TableHead className={`${head} pr-5`}><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.data.items.map((p) => {
              const s = status(p);
              const fixed = p.membershipType === "OWNER" || p.id === user?.id;
              return (
                <TableRow key={p.id}>
                  <TableCell className="max-w-64 py-3 pl-5">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{p.emailId}</p>
                  </TableCell>
                  <TableCell className="py-3">{p.membershipType === "OWNER" ? "Owner" : roleName(p.roleCodes[0])}</TableCell>
                  <TableCell className="max-w-56 py-3 whitespace-normal">{p.school?.schoolName ?? "All schools"}</TableCell>
                  <TableCell className="py-3">
                    <StatusPill tone={s.tone}>{s.label}</StatusPill>
                    <p className="mt-1 text-xs text-muted-foreground">{s.note}</p>
                  </TableCell>
                  <TableCell className="py-3 pr-5 text-right">
                    {canManage && !fixed ? <PortalButton onClick={() => setManaging(p)} aria-label={`Manage ${p.name}`}>Manage</PortalButton> : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {last > 1 ? (
        <div className="flex items-center justify-between gap-3 border-t px-5 py-4 text-sm">
          <span className="text-muted-foreground">Page {page} of {last}</span>
          <div className="flex gap-2">
            <PortalButton disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</PortalButton>
            <PortalButton disabled={page >= last} onClick={() => setPage(page + 1)}>Next</PortalButton>
          </div>
        </div>
      ) : null}
      {managing ? <ManagePerson person={managing} onClose={() => setManaging(null)} onChanged={() => { setManaging(null); onChanged(); }} /> : null}
    </SectionCard>
  );
}

function ManagePerson({ person: p, onClose, onChanged }: { person: Person; onClose: () => void; onChanged: () => void }) {
  const family = p.roleCodes.some((r) => r === "STUDENT" || r === "PARENT");
  const roles = useApi<Role[]>(`/rbac/assignable-roles${p.school ? `?schoolId=${p.school.id}` : ""}`);
  const current = p.roleCodes[0] ?? "";
  const [role, setRole] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(what: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    try {
      await what();
      toast.add({ title: done, type: "success" });
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
      setBusy(false);
    }
  }

  const options = [...new Set([current, ...(roles.data ?? []).map((r) => r.roleCode)])];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{p.name}</DialogTitle>
          <DialogDescription>{p.emailId}, {p.school?.schoolName ?? "all schools"}</DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {family ? null : (
          <FormField label="Role" htmlFor="person-role">
            <NativeSelect id="person-role" className="w-full" value={role} disabled={busy || !roles.data} onChange={(e) => setRole(e.target.value)}>
              {options.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
            </NativeSelect>
          </FormField>
        )}
        <p className="text-sm text-muted-foreground">
          {p.isActive
            ? "If you turn off sign-in, this person is signed out at once and cannot come back in. Their records stay, and you can turn it on again."
            : "This person cannot sign in now. Turn sign-in on to let them back in with their old password."}
        </p>
        <DialogFooter className="gap-2 sm:justify-between">
          <PortalButton
            disabled={busy}
            className={p.isActive ? "text-destructive" : undefined}
            onClick={() => void run(() => apiPost(`/organizations/users/${p.id}/${p.isActive ? "deactivate" : "reactivate"}`, {}), p.isActive ? `${p.name} can no longer sign in` : `${p.name} can sign in again`)}
          >
            {p.isActive ? "Turn off sign-in" : "Turn on sign-in"}
          </PortalButton>
          {family ? null : (
            <PortalButton main disabled={busy || role === current} onClick={() => void run(() => apiPatch(`/organizations/members/${p.id}/role`, { roleCode: role }), `${p.name} is now ${roleName(role)}`)}>
              Save role
            </PortalButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const EMPTY = { firstName: "", lastName: "", email: "", phoneNumber: "", designation: "", password: "" };
type Field = keyof typeof EMPTY | "schoolId" | "roleCode";

function AddPerson({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const scope = useOrgScope();
  const [form, setForm] = useState(EMPTY);
  const [school, setSchool] = useState(scope.schoolId ? String(scope.schoolId) : "");
  const [role, setRole] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Partial<Record<Field, string>>>({});
  const roles = useApi<Role[]>(`/rbac/assignable-roles${school ? `?schoolId=${school}` : ""}`);
  const order = school ? SCHOOL_ROLES : OFFICE_ROLES;
  const options = order.filter((code) => roles.data?.some((r) => r.roleCode === code));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFields({});
    try {
      await apiPost("/organizations/members", { ...form, designation: form.designation.trim() || roleName(role), roleCode: role, schoolId: school ? Number(school) : null });
      toast.add({ title: `${form.firstName} added`, type: "success" });
      onAdded();
    } catch (err) {
      const found = err instanceof ApiError ? parseZodFieldErrors(err.details) : {};
      setFields(found as Partial<Record<Field, string>>);
      setError(Object.keys(found).length ? "Check the marked boxes." : err instanceof ApiError ? err.message : "Could not add this person. Try again.");
      setSaving(false);
    }
  }

  const text = (key: keyof typeof EMPTY, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <FormField label={label} htmlFor={`add-${key}`} error={fields[key]}>
      <Input id={`add-${key}`} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </FormField>
  );
  return (
    <FormDialog open onOpenChange={(open) => !open && onClose()} size="lg" title="Add a person" description="They can sign in as soon as you give them the email and first password." submitLabel="Add person" saving={saving} error={error} onSubmit={submit}>
      <FieldGrid>
        <FormField label="Works in" htmlFor="add-school" error={fields.schoolId}>
          <NativeSelect id="add-school" className="w-full" value={school} onChange={(e) => { setSchool(e.target.value); setRole(""); }}>
            <option value="">All schools (organization office)</option>
            {scope.schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label="Role" htmlFor="add-role" error={fields.roleCode}>
          <NativeSelect id="add-role" className="w-full" required value={role} disabled={!options.length} onChange={(e) => setRole(e.target.value)}>
            <option value="">{roles.error ? "Roles could not be loaded" : "Choose a role"}</option>
            {options.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
          </NativeSelect>
        </FormField>
        {text("firstName", "First name")}
        {text("lastName", "Last name")}
        {text("email", "Email", { type: "email" })}
        {text("phoneNumber", "Phone", { type: "tel" })}
        {text("designation", "Job title (optional)", { required: false, placeholder: role ? roleName(role) : undefined })}
        <FormField label="First password (8 characters or more)" htmlFor="add-password" error={fields.password}>
          <PasswordInput id="add-password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </FormField>
      </FieldGrid>
    </FormDialog>
  );
}
