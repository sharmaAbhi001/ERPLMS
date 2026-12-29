import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useOutletContext, Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CalendarRange,
  Clock,
  FileBadge,
  GraduationCap,
  Layers,
  Link2,
  Plus,
  Receipt,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import {
  CardGridSkeleton,
  CodeChip,
  CountLabel,
  FieldGrid,
  FieldGroupLabel,
  FormDialog,
  PageStack,
  PersonCell,
  SearchInput,
  SectionCard,
  StatRowSkeleton,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { NativeSelect } from "@/components/ui/native-select";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SessionCtx } from "./session-ctx";

export type { SessionCtx };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function errorText(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

function matches(query: string, ...values: Array<string | number | null | undefined>) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return values.some((v) => v != null && String(v).toLowerCase().includes(q));
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}


/* ------------------------------------------------------------------ */
/* Academics overview                                                  */
/* ------------------------------------------------------------------ */

type Term = { id: number; termName: string; termCode: string; startDate?: string; endDate?: string };

export function AcademicsOverviewPage() {
  const { academicYearId } = useOutletContext<SessionCtx>();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<{
    academicYear: string;
    academicYearCode?: string;
    status: string;
    startDate: string;
    endDate: string;
    terms: Term[];
    school?: { schoolName: string };
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    apiGet<typeof session>(`/academics/sessions/${academicYearId}`)
      .then(setSession)
      .catch(() => setSession(null))
      .finally(() => setLoading(false));
  }, [academicYearId]);

  const progress = useMemo(() => {
    if (!session) return 0;
    const a = new Date(session.startDate).getTime();
    const b = new Date(session.endDate).getTime();
    if (!a || !b || b <= a) return 0;
    return Math.min(100, Math.max(0, ((Date.now() - a) / (b - a)) * 100));
  }, [session]);

  const links = [
    { to: "../classes", icon: Layers, title: "Classes & sections", text: "Grades and their sections" },
    { to: "../subjects", icon: BookOpen, title: "Subjects", text: "Subject catalogue" },
    { to: "../timetable", icon: CalendarRange, title: "Timetable", text: "Weekly class schedules" },
    { to: "../exams", icon: FileBadge, title: "Exams", text: "Exams, papers and marks" },
  ];

  return (
    <PageStack>
      <PageHeader
        icon={GraduationCap}
        title="Academics"
        description={session ? `${session.academicYear}${session.school ? ` · ${session.school.schoolName}` : ""}` : "Academic year overview"}
        actions={
          <Button variant="outline" nativeButton={false} render={<Link to="../academics/terms" />}>
            <CalendarDays data-icon="inline-start" />
            Manage terms
          </Button>
        }
      />

      {loading ? (
        <StatRowSkeleton />
      ) : !session ? (
        <TableCard>
          <TableEmpty icon={GraduationCap} title="Academic year not found" description="Go back to the school and open a year again." />
        </TableCard>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={CalendarDays} label="Academic year" value={session.academicYear} hint={session.academicYearCode} />
            <StatCard
              icon={GraduationCap}
              tone={session.status === "ACTIVE" ? "success" : "warning"}
              label="Status"
              value={titleCase(session.status)}
              hint={session.status === "ACTIVE" ? "Open for daily work" : "Not active yet"}
            />
            <StatCard icon={CalendarRange} tone="info" label="Duration" value={`${formatDate(session.startDate)}`} hint={`to ${formatDate(session.endDate)}`} />
            <StatCard icon={Layers} tone="neutral" label="Terms" value={session.terms?.length ?? 0} hint="Inside this year" />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <SectionCard
              className="xl:col-span-2"
              title="Terms"
              description="Exam and reporting periods inside this year."
              actions={
                <Button size="sm" variant="outline" nativeButton={false} render={<Link to="../academics/terms" />}>
                  <Plus data-icon="inline-start" />
                  Add term
                </Button>
              }
              contentClassName="p-0"
            >
              {session.terms?.length ? (
                <ul className="divide-y divide-border">
                  {session.terms.map((t, i) => (
                    <li key={t.id} className="flex items-center gap-4 px-5 py-3.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{t.termName}</p>
                        {t.startDate ? (
                          <p className="text-xs text-muted-foreground">
                            {formatDate(t.startDate)} – {formatDate(t.endDate)}
                          </p>
                        ) : null}
                      </div>
                      <CodeChip>{t.termCode}</CodeChip>
                    </li>
                  ))}
                </ul>
              ) : (
                <TableEmpty icon={CalendarDays} title="No terms yet" description="Split the year into terms such as Term 1 and Term 2." />
              )}
            </SectionCard>

            <SectionCard title="Year progress" description={`${formatDate(session.startDate)} – ${formatDate(session.endDate)}`}>
              <p className="text-3xl font-semibold tracking-tight tabular-nums">{Math.round(progress)}%</p>
              <p className="text-sm text-muted-foreground">of the academic year completed</p>
              <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                <span>Start</span>
                <span>End</span>
              </div>
            </SectionCard>
          </div>

          <section>
            <h2 className="mb-3 text-base font-semibold tracking-tight">Set up the year</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {links.map(({ to, icon: Icon, title, text }) => (
                <Link key={to} to={to} className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Card className="h-full transition-shadow group-hover:shadow-md">
                    <CardContent className="flex items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-5" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{title}</p>
                        <p className="truncate text-xs text-muted-foreground">{text}</p>
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Terms                                                               */
/* ------------------------------------------------------------------ */

const EMPTY_TERM = { termName: "", termCode: "", startDate: "", endDate: "" };

export function TermsPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const [terms, setTerms] = useState<Term[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_TERM);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setTerms(await apiGet(`/academics/terms?academicYearId=${academicYearId}`));
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academicYearId]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiPost("/academics/terms", { schoolId, academicYearId, ...form });
      setForm(EMPTY_TERM);
      setOpen(false);
      await load();
    } catch (err) {
      setError(errorText(err, "Could not add the term"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={CalendarDays}
        crumbs={[{ label: "Academics", to: "../academics" }, { label: "Terms" }]}
        title="Terms"
        description="Exam and reporting periods within this academic year."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus data-icon="inline-start" />
            Add term
          </Button>
        }
      />

      <TableCard footer={!loading && terms.length ? <CountLabel count={terms.length} noun="term" /> : undefined}>
        {loading ? (
          <TableSkeleton rows={3} cols={4} />
        ) : terms.length === 0 ? (
          <TableEmpty
            icon={CalendarDays}
            title="No terms yet"
            description="Add Term 1, Term 2 and so on to group exams and report cards."
            action={
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus data-icon="inline-start" />
                Add term
              </Button>
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Term</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Starts</TableHead>
                <TableHead>Ends</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {terms.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.termName}</TableCell>
                  <TableCell>
                    <CodeChip>{t.termCode}</CodeChip>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(t.startDate)}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(t.endDate)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableCard>

      <FormDialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setError(null);
        }}
        title="Add term"
        description="Terms must fall inside the academic year dates."
        onSubmit={onSubmit}
        submitLabel={saving ? "Adding…" : "Add term"}
        saving={saving}
        error={error}
      >
        <FieldGrid>
          <FormField label="Term name">
            <Input required placeholder="Term 1" value={form.termName} onChange={(e) => setForm({ ...form, termName: e.target.value })} />
          </FormField>
          <FormField label="Code">
            <Input required placeholder="T1" value={form.termCode} onChange={(e) => setForm({ ...form, termCode: e.target.value })} />
          </FormField>
          <FormField label="Start date">
            <DatePicker required value={form.startDate} onChange={(startDate) => setForm({ ...form, startDate })} />
          </FormField>
          <FormField label="End date">
            <DatePicker required value={form.endDate} onChange={(endDate) => setForm({ ...form, endDate })} />
          </FormField>
        </FieldGrid>
      </FormDialog>
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Classes                                                             */
/* ------------------------------------------------------------------ */

type ClassRow = {
  id: number;
  className: string;
  classCode: string;
  sections: Array<{ id: number; sectionName: string; sectionCode: string }>;
};

export function ClassesPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<"class" | "section" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [classForm, setClassForm] = useState({ className: "", classCode: "" });
  const [sectionForm, setSectionForm] = useState({ classId: "", sectionName: "", sectionCode: "" });

  async function load() {
    setClasses(await apiGet(`/academics/classes?schoolId=${schoolId}`));
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  function close() {
    setDialog(null);
    setError(null);
  }

  async function createClass(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiPost("/academics/classes", { schoolId, ...classForm });
      setClassForm({ className: "", classCode: "" });
      close();
      await load();
    } catch (err) {
      setError(errorText(err, "Could not create the class"));
    } finally {
      setSaving(false);
    }
  }

  async function createSection(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiPost("/academics/sections", {
        classId: Number(sectionForm.classId),
        sectionName: sectionForm.sectionName,
        sectionCode: sectionForm.sectionCode,
      });
      setSectionForm({ classId: "", sectionName: "", sectionCode: "" });
      close();
      await load();
    } catch (err) {
      setError(errorText(err, "Could not create the section"));
    } finally {
      setSaving(false);
    }
  }

  function addSectionFor(classId?: number) {
    setSectionForm({ classId: classId ? String(classId) : "", sectionName: "", sectionCode: "" });
    setDialog("section");
  }

  const filtered = classes.filter((c) => matches(query, c.className, c.classCode));
  const sectionCount = classes.reduce((n, c) => n + c.sections.length, 0);

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.classes}
        title="Classes & sections"
        description={loading ? "Grades and their sections for this school." : `${classes.length} classes · ${sectionCount} sections`}
        actions={
          <>
            <Button variant="outline" disabled={!classes.length} onClick={() => addSectionFor()}>
              <Layers data-icon="inline-start" />
              Add section
            </Button>
            <Button onClick={() => setDialog("class")}>
              <Plus data-icon="inline-start" />
              Add class
            </Button>
          </>
        }
      />

      {!loading && classes.length > 0 ? (
        <SearchInput value={query} onChange={setQuery} placeholder="Search classes" />
      ) : null}

      {loading ? (
        <CardGridSkeleton count={6} className="sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" height="h-32" />
      ) : classes.length === 0 ? (
        <TableCard>
          <TableEmpty
            icon={Layers}
            title="No classes yet"
            description="Create classes like Class 1, Class 2, then add sections A, B, C to each."
            action={
              <Button size="sm" onClick={() => setDialog("class")}>
                <Plus data-icon="inline-start" />
                Add class
              </Button>
            }
          />
        </TableCard>
      ) : filtered.length === 0 ? (
        <TableCard>
          <TableEmpty icon={Layers} title="No matching classes" description={`Nothing matches “${query}”.`} />
        </TableCard>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((c) => (
            <Card key={c.id}>
              <CardContent className="space-y-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary">
                    {c.classCode.slice(0, 3)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{c.className}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.sections.length} {c.sections.length === 1 ? "section" : "sections"}
                    </p>
                  </div>
                  <CodeChip>{c.classCode}</CodeChip>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {c.sections.map((s) => (
                    <span
                      key={s.id}
                      className="inline-flex items-center rounded-md border border-border bg-muted/50 px-2 py-1 text-xs font-medium"
                      title={s.sectionCode}
                    >
                      {s.sectionName}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => addSectionFor(c.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
                  >
                    <Plus className="size-3" />
                    Section
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FormDialog
        open={dialog === "class"}
        onOpenChange={(v) => (v ? setDialog("class") : close())}
        title="Add class"
        description="A class is a grade, e.g. Class 5. Add sections after creating it."
        onSubmit={createClass}
        submitLabel={saving ? "Creating…" : "Create class"}
        saving={saving}
        error={error}
      >
        <FieldGrid>
          <FormField label="Class name">
            <Input required placeholder="Class 5" value={classForm.className} onChange={(e) => setClassForm({ ...classForm, className: e.target.value })} />
          </FormField>
          <FormField label="Code">
            <Input required placeholder="C5" value={classForm.classCode} onChange={(e) => setClassForm({ ...classForm, classCode: e.target.value })} />
          </FormField>
        </FieldGrid>
      </FormDialog>

      <FormDialog
        open={dialog === "section"}
        onOpenChange={(v) => (v ? setDialog("section") : close())}
        title="Add section"
        description="Sections split a class into groups, e.g. 5-A and 5-B."
        onSubmit={createSection}
        submitLabel={saving ? "Creating…" : "Create section"}
        saving={saving}
        error={error}
      >
        <FormField label="Class">
          <NativeSelect
            className="w-full"
            required
            value={sectionForm.classId}
            onChange={(e) => setSectionForm({ ...sectionForm, classId: e.target.value })}
          >
            <option value="">Select class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.className}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FieldGrid>
          <FormField label="Section name">
            <Input required placeholder="A" value={sectionForm.sectionName} onChange={(e) => setSectionForm({ ...sectionForm, sectionName: e.target.value })} />
          </FormField>
          <FormField label="Code">
            <Input required placeholder="5A" value={sectionForm.sectionCode} onChange={(e) => setSectionForm({ ...sectionForm, sectionCode: e.target.value })} />
          </FormField>
        </FieldGrid>
      </FormDialog>
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Shared person form (teachers + staff)                               */
/* ------------------------------------------------------------------ */

type PersonForm = {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  password: string;
  designation: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
};

function PersonFields<T extends PersonForm>({
  form,
  setForm,
  extra,
}: {
  form: T;
  setForm: (f: T) => void;
  extra?: React.ReactNode;
}) {
  return (
    <>
      <FieldGroupLabel>Basic details</FieldGroupLabel>
      <FieldGrid>
        <FormField label="First name">
          <Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
        </FormField>
        <FormField label="Last name">
          <Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
        </FormField>
        <FormField label="Designation">
          <Input required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
        </FormField>
        {extra}
      </FieldGrid>

      <FieldGroupLabel>Login & contact</FieldGroupLabel>
      <FieldGrid>
        <FormField label="Email">
          <Input required type="email" placeholder="name@school.edu.in" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </FormField>
        <FormField label="Phone">
          <Input required type="tel" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} />
        </FormField>
        <FormField label="Password" className="sm:col-span-2">
          <PasswordInput
            required
            minLength={8}
            placeholder="At least 8 characters"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            autoComplete="new-password"
          />
        </FormField>
      </FieldGrid>

      <FieldGroupLabel>Address (optional)</FieldGroupLabel>
      <FieldGrid>
        <FormField label="Address" className="sm:col-span-2">
          <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </FormField>
        <FormField label="City">
          <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </FormField>
        <FormField label="State">
          <Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
        </FormField>
        <FormField label="PIN code">
          <Input value={form.zipCode} onChange={(e) => setForm({ ...form, zipCode: e.target.value })} />
        </FormField>
        <FormField label="Country">
          <Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
        </FormField>
      </FieldGrid>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Teachers                                                            */
/* ------------------------------------------------------------------ */

const EMPTY_TEACHER_FORM: PersonForm = {
  firstName: "",
  lastName: "",
  email: "",
  phoneNumber: "",
  password: "",
  designation: "Teacher",
  address: "",
  city: "",
  state: "",
  zipCode: "",
  country: "",
};

const STAFF_ROLE_CODES = ["STAFF", "ACCOUNTANT", "ACADEMIC_COORDINATOR", "SCHOOL_ADMIN"] as const;
type StaffRoleCode = (typeof STAFF_ROLE_CODES)[number];

const EMPTY_STAFF_FORM: PersonForm & { roleCode: StaffRoleCode } = {
  ...EMPTY_TEACHER_FORM,
  designation: "Clerk",
  roleCode: "STAFF",
};

type TeacherRow = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  designation: string;
  phoneNumber?: string | null;
};

export function TeachersPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<"add" | "assign" | null>(null);
  const [form, setForm] = useState(EMPTY_TEACHER_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setTeachers(await apiGet(`/teachers?schoolId=${schoolId}`));
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiPost("/teachers", { schoolId, ...form });
      setForm(EMPTY_TEACHER_FORM);
      setDialog(null);
      await load();
    } catch (err) {
      setError(errorText(err, "Failed to add teacher"));
    } finally {
      setSaving(false);
    }
  }

  const filtered = teachers.filter((t) => matches(query, t.firstName, t.lastName, t.email, t.designation));

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.teachers}
        title="Teachers"
        description="Teaching staff, their logins and class assignments."
        actions={
          <>
            <Button variant="outline" disabled={!teachers.length} onClick={() => setDialog("assign")}>
              <Link2 data-icon="inline-start" />
              Assign to class
            </Button>
            <Button onClick={() => setDialog("add")}>
              <UserPlus data-icon="inline-start" />
              Add teacher
            </Button>
          </>
        }
      />

      <TableCard
        toolbar={
          <>
            <SearchInput value={query} onChange={setQuery} placeholder="Search name, email or designation" />
            {!loading ? <CountLabel count={filtered.length} noun="teacher" /> : null}
          </>
        }
      >
        {loading ? (
          <TableSkeleton rows={6} cols={3} avatar />
        ) : teachers.length === 0 ? (
          <TableEmpty
            icon={PAGE_ICONS.teachers ?? UsersRound}
            title="No teachers yet"
            description="Add teachers to give them a login and assign them to classes."
            action={
              <Button size="sm" onClick={() => setDialog("add")}>
                <UserPlus data-icon="inline-start" />
                Add teacher
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <TableEmpty icon={UsersRound} title="No matching teachers" description={`Nothing matches “${query}”.`} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Teacher</TableHead>
                <TableHead>Designation</TableHead>
                <TableHead>Phone</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    <PersonCell name={`${t.firstName} ${t.lastName}`} sub={t.email} />
                  </TableCell>
                  <TableCell>{t.designation}</TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">{t.phoneNumber || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableCard>

      <FormDialog
        open={dialog === "add"}
        onOpenChange={(v) => {
          setDialog(v ? "add" : null);
          if (!v) setError(null);
        }}
        title="Add teacher"
        description="Creates a teacher profile and a login with the Teacher role."
        onSubmit={onSubmit}
        submitLabel={saving ? "Adding…" : "Add teacher"}
        saving={saving}
        error={error}
        size="lg"
      >
        <PersonFields form={form} setForm={setForm} />
      </FormDialog>

      <TeacherAssignDialog
        open={dialog === "assign"}
        onOpenChange={(v) => setDialog(v ? "assign" : null)}
        schoolId={schoolId}
        academicYearId={academicYearId}
        teachers={teachers}
      />
    </PageStack>
  );
}

function TeacherAssignDialog({
  open,
  onOpenChange,
  schoolId,
  academicYearId,
  teachers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schoolId: number;
  academicYearId: number;
  teachers: Array<{ id: number; firstName: string; lastName: string }>;
}) {
  const [classes, setClasses] = useState<Array<{ id: number; className: string; sections: Array<{ id: number; sectionName: string }> }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: number; subjectName: string }>>([]);
  const [form, setForm] = useState({ teacherId: "", classId: "", sectionId: "", subjectId: "", asClassTeacher: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void Promise.all([
      apiGet<typeof classes>(`/academics/classes?schoolId=${schoolId}`),
      apiGet<typeof subjects>(`/subjects?schoolId=${schoolId}`),
    ])
      .then(([c, s]) => {
        setClasses(c);
        setSubjects(s);
      })
      .catch(() => undefined);
  }, [open, schoolId]);

  const cls = classes.find((c) => String(c.id) === form.classId);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(null);
    setSaving(true);
    try {
      await apiPost("/teachers/assignments", {
        schoolId,
        academicYearId,
        teacherId: Number(form.teacherId),
        classId: Number(form.classId),
        sectionId: Number(form.sectionId),
        subjectId: form.subjectId ? Number(form.subjectId) : undefined,
        asClassTeacher: form.asClassTeacher,
      });
      const t = teachers.find((x) => String(x.id) === form.teacherId);
      setDone(`${t ? `${t.firstName} ${t.lastName}` : "Teacher"} assigned to ${cls?.className ?? "class"}.`);
      setForm({ teacherId: "", classId: "", sectionId: "", subjectId: "", asClassTeacher: false });
    } catch (err) {
      setError(errorText(err, "Could not save the assignment"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) {
          setError(null);
          setDone(null);
        }
      }}
      title="Assign teacher"
      description="Link a teacher to a class section for this academic year."
      onSubmit={onSubmit}
      submitLabel={saving ? "Saving…" : "Assign"}
      saving={saving}
      error={error}
    >
      {done ? (
        <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success-foreground">{done}</p>
      ) : null}
      <FormField label="Teacher">
        <NativeSelect className="w-full" required value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
          <option value="">Select teacher</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.firstName} {t.lastName}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FieldGrid>
        <FormField label="Class">
          <NativeSelect className="w-full" required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: "" })}>
            <option value="">Select class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.className}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Section">
          <NativeSelect className="w-full" required disabled={!cls} value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })}>
            <option value="">{cls ? "Select section" : "Pick a class first"}</option>
            {(cls?.sections ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.sectionName}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </FieldGrid>
      <FormField label="Subject (optional)">
        <NativeSelect className="w-full" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })}>
          <option value="">No specific subject</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.subjectName}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 py-2.5 text-sm">
        <Checkbox checked={form.asClassTeacher} onCheckedChange={(v) => setForm({ ...form, asClassTeacher: Boolean(v) })} />
        <span>
          <span className="font-medium">Make class teacher</span>
          <span className="block text-xs text-muted-foreground">One class teacher per section per year.</span>
        </span>
      </label>
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* Staff                                                               */
/* ------------------------------------------------------------------ */

type StaffRow = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  designation: string;
  phoneNumber?: string | null;
  user?: { roles?: Array<{ role: { roleCode: string; roleName: string } }> };
};

const ROLE_TONE: Record<string, StatusTone> = {
  SCHOOL_ADMIN: "info",
  ACCOUNTANT: "warning",
  ACADEMIC_COORDINATOR: "success",
  STAFF: "muted",
};

export function SchoolStaffPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [roles, setRoles] = useState<Array<{ id: number; roleCode: string; roleName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_STAFF_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [staff, assignable] = await Promise.all([
      apiGet<StaffRow[]>(`/staff?schoolId=${schoolId}`),
      apiGet<Array<{ id: number; roleCode: string; roleName: string }>>(`/rbac/assignable-roles?schoolId=${schoolId}`),
    ]);
    setRows(staff);
    const filtered = assignable.filter((r) => (STAFF_ROLE_CODES as readonly string[]).includes(r.roleCode));
    setRoles(filtered);
    if (filtered.length && !filtered.some((r) => r.roleCode === form.roleCode)) {
      setForm((f) => ({ ...f, roleCode: filtered[0].roleCode as StaffRoleCode }));
    }
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiPost("/staff", { schoolId, ...form });
      setForm(EMPTY_STAFF_FORM);
      setOpen(false);
      await load();
    } catch (err) {
      setError(errorText(err, "Failed to add staff"));
    } finally {
      setSaving(false);
    }
  }

  const roleOptions = roles.length
    ? roles
    : STAFF_ROLE_CODES.map((roleCode) => ({ id: roleCode, roleCode, roleName: titleCase(roleCode) }));
  const filtered = rows.filter((r) =>
    matches(query, r.firstName, r.lastName, r.email, r.designation, r.user?.roles?.[0]?.role.roleName),
  );

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.staff}
        title="Staff"
        description="Office, accounts and other non-teaching staff."
        actions={
          <Button onClick={() => setOpen(true)}>
            <UserPlus data-icon="inline-start" />
            Add staff
          </Button>
        }
      />

      <TableCard
        toolbar={
          <>
            <SearchInput value={query} onChange={setQuery} placeholder="Search name, email or role" />
            {!loading ? <CountLabel count={filtered.length} noun="staff member" /> : null}
          </>
        }
      >
        {loading ? (
          <TableSkeleton rows={5} cols={3} avatar />
        ) : rows.length === 0 ? (
          <TableEmpty
            icon={UsersRound}
            title="No staff yet"
            description="Add accountants, coordinators and office staff with their own logins."
            action={
              <Button size="sm" onClick={() => setOpen(true)}>
                <UserPlus data-icon="inline-start" />
                Add staff
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <TableEmpty icon={UsersRound} title="No matching staff" description={`Nothing matches “${query}”.`} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Designation</TableHead>
                <TableHead>Role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => {
                const role = r.user?.roles?.[0]?.role;
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <PersonCell name={`${r.firstName} ${r.lastName}`} sub={r.email} />
                    </TableCell>
                    <TableCell>{r.designation}</TableCell>
                    <TableCell>
                      {role ? (
                        <StatusBadge tone={ROLE_TONE[role.roleCode] ?? "muted"} icon={false}>
                          {role.roleName}
                        </StatusBadge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableCard>

      <FormDialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setError(null);
        }}
        title="Add staff member"
        description="Creates a staff profile and a login with the chosen role."
        onSubmit={onSubmit}
        submitLabel={saving ? "Adding…" : "Add staff"}
        saving={saving}
        error={error}
        size="lg"
      >
        <PersonFields
          form={form}
          setForm={setForm}
          extra={
            <FormField label="Role">
              <NativeSelect
                className="w-full"
                required
                value={form.roleCode}
                onChange={(e) => setForm({ ...form, roleCode: e.target.value as StaffRoleCode })}
              >
                {roleOptions.map((r) => (
                  <option key={r.id} value={r.roleCode}>
                    {r.roleName}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          }
        />
      </FormDialog>
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Fee invoices (legacy)                                               */
/* ------------------------------------------------------------------ */

const INVOICE_TONE: Record<string, StatusTone> = {
  PAID: "success",
  PARTIALLY_PAID: "warning",
  PENDING: "danger",
  UNPAID: "danger",
  CANCELLED: "muted",
};

export function FeeInvoicesPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [invoices, setInvoices] = useState<
    Array<{
      id: number;
      invoiceNumber: string;
      invoiceAmount: string;
      invoiceStatus: string;
      studentEnrollment?: { student: { firstName: string; lastName: string } };
    }>
  >([]);

  useEffect(() => {
    setLoading(true);
    apiGet<typeof invoices>(`/fees/invoices?schoolId=${schoolId}`)
      .then(setInvoices)
      .catch(() => setInvoices([]))
      .finally(() => setLoading(false));
  }, [schoolId]);

  const studentName = (inv: (typeof invoices)[number]) =>
    inv.studentEnrollment?.student ? `${inv.studentEnrollment.student.firstName} ${inv.studentEnrollment.student.lastName}` : "Student";
  const filtered = invoices.filter((inv) => matches(query, inv.invoiceNumber, studentName(inv), inv.invoiceStatus));
  const total = filtered.reduce((n, inv) => n + Number(inv.invoiceAmount || 0), 0);

  return (
    <PageStack>
      <PageHeader icon={Receipt} title="Fee invoices" description="Invoices raised to students and their payment status." />
      <TableCard
        toolbar={
          <>
            <SearchInput value={query} onChange={setQuery} placeholder="Search invoice or student" />
            {!loading ? <CountLabel count={filtered.length} noun="invoice" /> : null}
          </>
        }
        footer={
          !loading && filtered.length ? (
            <>
              <span>Total invoiced</span>
              <span className="font-semibold text-foreground tabular-nums">{formatINR(total)}</span>
            </>
          ) : undefined
        }
      >
        {loading ? (
          <TableSkeleton rows={6} cols={4} />
        ) : invoices.length === 0 ? (
          <TableEmpty icon={Receipt} title="No invoices yet" description="Invoices appear here once they are raised." />
        ) : filtered.length === 0 ? (
          <TableEmpty icon={Receipt} title="No matching invoices" description={`Nothing matches “${query}”.`} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Student</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="font-mono text-xs">{inv.invoiceNumber}</TableCell>
                  <TableCell className="font-medium">{studentName(inv)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatINR(Number(inv.invoiceAmount || 0))}</TableCell>
                  <TableCell>
                    <StatusBadge tone={INVOICE_TONE[inv.invoiceStatus] ?? "muted"}>{titleCase(inv.invoiceStatus)}</StatusBadge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableCard>
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Periods                                                             */
/* ------------------------------------------------------------------ */

type Period = { id: number; periodName: string; periodNumber: number; startTime?: string; endTime?: string };

function formatTime(value?: string) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function minutesBetween(a?: string, b?: string) {
  if (!a || !b) return null;
  const m = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);
  return Number.isFinite(m) && m > 0 ? m : null;
}

export function PeriodsPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ periodName: "", periodNumber: "1", startTime: "09:00", endTime: "09:45" });

  async function load() {
    const list = await apiGet<Period[]>(`/timetable/periods?schoolId=${schoolId}`);
    setPeriods([...list].sort((a, b) => a.periodNumber - b.periodNumber));
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  function openAdd() {
    const next = (periods.at(-1)?.periodNumber ?? 0) + 1;
    setForm({ periodName: `Period ${next}`, periodNumber: String(next), startTime: form.startTime, endTime: form.endTime });
    setOpen(true);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      // The API stores a full timestamp; only the time of day matters.
      const at = (hhmm: string) => new Date(`2026-01-01T${hhmm}`).toISOString();
      await apiPost("/timetable/periods", {
        schoolId,
        periodName: form.periodName,
        periodNumber: Number(form.periodNumber),
        startTime: at(form.startTime),
        endTime: at(form.endTime),
      });
      setOpen(false);
      await load();
    } catch (err) {
      setError(errorText(err, "Could not add the period"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={Clock}
        crumbs={[{ label: "Timetable", to: "../timetable" }, { label: "Periods" }]}
        title="Bell periods"
        description="The daily period schedule used to build class timetables."
        actions={
          <Button onClick={openAdd}>
            <Plus data-icon="inline-start" />
            Add period
          </Button>
        }
      />

      <TableCard footer={!loading && periods.length ? <CountLabel count={periods.length} noun="period" /> : undefined}>
        {loading ? (
          <TableSkeleton rows={6} cols={4} />
        ) : periods.length === 0 ? (
          <TableEmpty
            icon={Clock}
            title="No periods yet"
            description="Define Period 1, Period 2 and so on with their start and end times."
            action={
              <Button size="sm" onClick={openAdd}>
                <Plus data-icon="inline-start" />
                Add period
              </Button>
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">#</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Time</TableHead>
                <TableHead className="text-right">Length</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {periods.map((p) => {
                const mins = minutesBetween(p.startTime, p.endTime);
                return (
                  <TableRow key={p.id}>
                    <TableCell>
                      <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {p.periodNumber}
                      </span>
                    </TableCell>
                    <TableCell className="font-medium">{p.periodName}</TableCell>
                    <TableCell className="tabular-nums">
                      {formatTime(p.startTime)} – {formatTime(p.endTime)}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">{mins ? `${mins} min` : "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableCard>

      <FormDialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setError(null);
        }}
        title="Add period"
        onSubmit={onSubmit}
        submitLabel={saving ? "Adding…" : "Add period"}
        saving={saving}
        error={error}
      >
        <FieldGrid>
          <FormField label="Name">
            <Input required value={form.periodName} onChange={(e) => setForm({ ...form, periodName: e.target.value })} />
          </FormField>
          <FormField label="Number">
            <Input required type="number" min={1} value={form.periodNumber} onChange={(e) => setForm({ ...form, periodNumber: e.target.value })} />
          </FormField>
          <FormField label="Starts at">
            <Input required type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
          </FormField>
          <FormField label="Ends at">
            <Input required type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
          </FormField>
        </FieldGrid>
      </FormDialog>
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Parents                                                             */
/* ------------------------------------------------------------------ */

export function ParentsPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<
    Array<{
      id: number;
      firstName: string;
      lastName: string;
      email: string;
      phoneNumber?: string | null;
      students?: Array<{ relationship?: string; student?: { firstName: string; lastName: string } }>;
    }>
  >([]);

  useEffect(() => {
    setLoading(true);
    apiGet<typeof rows>(`/parents?schoolId=${schoolId}`)
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [schoolId]);

  const filtered = rows.filter((r) => matches(query, r.firstName, r.lastName, r.email, r.phoneNumber));

  return (
    <PageStack>
      <PageHeader
        icon={UsersRound}
        title="Parents"
        description="Guardian accounts linked to students. Parents are added during admission."
        actions={
          <Button variant="outline" nativeButton={false} render={<Link to="../students/new" />}>
            <UserPlus data-icon="inline-start" />
            Admit student
          </Button>
        }
      />
      <TableCard
        toolbar={
          <>
            <SearchInput value={query} onChange={setQuery} placeholder="Search name, email or phone" />
            {!loading ? <CountLabel count={filtered.length} noun="parent" /> : null}
          </>
        }
      >
        {loading ? (
          <TableSkeleton rows={6} cols={3} avatar />
        ) : rows.length === 0 ? (
          <TableEmpty icon={UsersRound} title="No parents yet" description="Parent logins are created when you admit a student." />
        ) : filtered.length === 0 ? (
          <TableEmpty icon={UsersRound} title="No matching parents" description={`Nothing matches “${query}”.`} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Parent</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Children</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => {
                const kids = (r.students ?? [])
                  .map((s) => (s.student ? `${s.student.firstName} ${s.student.lastName}` : null))
                  .filter(Boolean);
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <PersonCell name={`${r.firstName} ${r.lastName}`} sub={r.email} />
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">{r.phoneNumber || "—"}</TableCell>
                    <TableCell className={cn(!kids.length && "text-muted-foreground")}>
                      {kids.length ? kids.join(", ") : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableCard>
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Subjects                                                            */
/* ------------------------------------------------------------------ */

export function SubjectsPage() {
  const { schoolId } = useOutletContext<SessionCtx>();
  const [rows, setRows] = useState<Array<{ id: number; subjectName: string; subjectCode: string; status?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ subjectName: "", subjectCode: "" });

  async function load() {
    setRows(await apiGet(`/subjects?schoolId=${schoolId}`));
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiPost("/subjects", { schoolId, ...form });
      setForm({ subjectName: "", subjectCode: "" });
      setOpen(false);
      await load();
    } catch (err) {
      setError(errorText(err, "Could not add the subject"));
    } finally {
      setSaving(false);
    }
  }

  const filtered = rows.filter((r) => matches(query, r.subjectName, r.subjectCode));

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.subjects ?? BookOpen}
        title="Subjects"
        description="The subject catalogue used for timetables, teacher assignments and exams."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus data-icon="inline-start" />
            Add subject
          </Button>
        }
      />

      {!loading && rows.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput value={query} onChange={setQuery} placeholder="Search subjects" />
          <CountLabel count={filtered.length} noun="subject" />
        </div>
      ) : null}

      {loading ? (
        <CardGridSkeleton count={8} className="sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" height="h-16" />
      ) : rows.length === 0 ? (
        <TableCard>
          <TableEmpty
            icon={BookOpen}
            title="No subjects yet"
            description="Add subjects such as Mathematics, English and Science."
            action={
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus data-icon="inline-start" />
                Add subject
              </Button>
            }
          />
        </TableCard>
      ) : filtered.length === 0 ? (
        <TableCard>
          <TableEmpty icon={BookOpen} title="No matching subjects" description={`Nothing matches “${query}”.`} />
        </TableCard>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((r) => (
            <Card key={r.id} size="sm">
              <CardContent className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <BookOpen className="size-4" strokeWidth={1.75} />
                </span>
                <p className="min-w-0 flex-1 truncate font-medium">{r.subjectName}</p>
                <CodeChip>{r.subjectCode}</CodeChip>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FormDialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setError(null);
        }}
        title="Add subject"
        onSubmit={onSubmit}
        submitLabel={saving ? "Adding…" : "Add subject"}
        saving={saving}
        error={error}
      >
        <FieldGrid>
          <FormField label="Subject name">
            <Input required placeholder="Mathematics" value={form.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} />
          </FormField>
          <FormField label="Code">
            <Input required placeholder="MATH" value={form.subjectCode} onChange={(e) => setForm({ ...form, subjectCode: e.target.value })} />
          </FormField>
        </FieldGrid>
      </FormDialog>
    </PageStack>
  );
}

