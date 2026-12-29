import { useEffect, useState, type FormEvent } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CircleCheck, GraduationCap, Plus, School, Trash2, UserPlus, UsersRound } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { NativeSelect } from "@/components/ui/native-select";
import { FieldGrid, FormError, PageStack, SectionCard } from "@/components/data-kit";
import { initials } from "@/lib/format";
import type { SessionCtx } from "./session-ctx";
import { EMPTY_ADMIT, EMPTY_PARENT, type ClassOption, type ParentForm } from "./students-types";

const RELATIONSHIPS: Array<{ value: ParentForm["relationship"]; label: string }> = [
  { value: "FATHER", label: "Father" },
  { value: "MOTHER", label: "Mother" },
  { value: "GUARDIAN", label: "Guardian" },
  { value: "OTHER", label: "Other" },
];

export function StudentAdmitPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const { schoolId: schoolParam, academicYearId: yearParam } = useParams();
  const directoryPath = `/s/${schoolParam ?? schoolId}/a/${yearParam ?? academicYearId}/students`;

  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [form, setForm] = useState(EMPTY_ADMIT);
  const [parents, setParents] = useState<ParentForm[]>([{ ...EMPTY_PARENT }]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ title: string; text: string; warn?: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`)
      .then(setClasses)
      .catch(() => setClasses([]));
  }, [schoolId]);

  const selectedClass = classes.find((c) => String(c.id) === form.classId);
  const sections = selectedClass?.sections ?? [];
  const selectedSection = sections.find((s) => String(s.id) === form.sectionId);
  const fullName = `${form.firstName} ${form.lastName}`.trim();

  function updateParent(index: number, patch: Partial<ParentForm>) {
    setParents((prev) =>
      prev.map((p, i) => {
        if (i !== index) return patch.isPrimary ? { ...p, isPrimary: false } : p;
        return { ...p, ...patch };
      }),
    );
  }

  async function admit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const result = await apiPost<{
        firstName: string;
        lastName: string;
        feesAssigned?: boolean;
        feeAssignmentError?: string | null;
      }>("/students/admit", {
        schoolId,
        academicYearId,
        classId: Number(form.classId),
        sectionId: Number(form.sectionId),
        rollNumber: form.rollNumber,
        student: {
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          password: form.password,
          phoneNumber: form.phoneNumber,
          gender: form.gender,
          dateOfBirth: form.dateOfBirth,
        },
        parents: parents.map((p) => ({
          firstName: p.firstName,
          lastName: p.lastName,
          email: p.email,
          phoneNumber: p.phoneNumber,
          password: p.password,
          relationship: p.relationship,
          isPrimary: p.isPrimary,
        })),
      });
      const logins = `Student login: ${form.email}. Parent login: ${parents.map((p) => p.email).join(", ")}.`;
      setSuccess(
        result.feesAssigned === false
          ? {
              title: `${form.firstName} ${form.lastName} admitted, but fees were not assigned`,
              text: `${logins} ${result.feeAssignmentError ?? "Set up a fee plan for this class, then assign it from Fees."}`,
              warn: true,
            }
          : {
              title: `${form.firstName} ${form.lastName} admitted`,
              text: `${logins} The class fee plan (if set up) was assigned automatically.`,
            },
      );
      setForm(EMPTY_ADMIT);
      setParents([{ ...EMPTY_PARENT }]);
      document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Admit failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={UserPlus}
        title="Admit student"
        description="Creates the student and guardian logins and enrols the student in this academic year."
        crumbs={[{ label: t("nav.students"), to: "../students" }, { label: t("dash.admitStudent") }]}
      />

      {success ? (
        <div
          className={
            success.warn
              ? "flex flex-wrap items-start gap-4 rounded-xl border border-warning/30 bg-warning-soft p-4"
              : "flex flex-wrap items-start gap-4 rounded-xl border border-success/30 bg-success-soft p-4"
          }
        >
          <CircleCheck className={success.warn ? "mt-0.5 size-5 text-warning-foreground" : "mt-0.5 size-5 text-success-foreground"} />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{success.title}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{success.text}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" nativeButton={false} render={<Link to={directoryPath} />}>
              View students
            </Button>
            <Button size="sm" onClick={() => setSuccess(null)}>
              Admit another
            </Button>
          </div>
        </div>
      ) : null}

      <form onSubmit={admit} className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <FormError error={error} />

          <SectionCard icon={GraduationCap} title="Student details" description="The student signs in with this email and password.">
            <FieldGrid>
              <FormField label="First name">
                <Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </FormField>
              <FormField label="Last name">
                <Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </FormField>
              <FormField label="Gender">
                <NativeSelect className="w-full" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </NativeSelect>
              </FormField>
              <FormField label="Date of birth">
                <DatePicker required value={form.dateOfBirth} onChange={(dateOfBirth) => setForm({ ...form, dateOfBirth })} />
              </FormField>
              <FormField label="Email (login)">
                <Input
                  required
                  type="email"
                  placeholder="student@school.edu.in"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </FormField>
              <FormField label="Phone">
                <Input required type="tel" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} />
              </FormField>
              <FormField label="Password" className="sm:col-span-2">
                <PasswordInput
                  required
                  minLength={8}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </FormField>
            </FieldGrid>
          </SectionCard>

          <SectionCard icon={School} title="Enrolment" description="Class, section and roll number for this academic year.">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Class">
                <NativeSelect
                  className="w-full"
                  required
                  value={form.classId}
                  onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: "" })}
                >
                  <option value="">Select class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.className}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <FormField label="Section">
                <NativeSelect
                  className="w-full"
                  required
                  disabled={!form.classId}
                  value={form.sectionId}
                  onChange={(e) => setForm({ ...form, sectionId: e.target.value })}
                >
                  <option value="">{form.classId ? "Select section" : "Pick a class first"}</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.sectionName}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <FormField label="Roll number">
                <Input required value={form.rollNumber} onChange={(e) => setForm({ ...form, rollNumber: e.target.value })} />
              </FormField>
            </div>
            {!classes.length ? (
              <p className="mt-3 text-sm text-muted-foreground">
                No classes yet.{" "}
                <Link to="../classes" className="font-medium text-primary hover:underline">
                  Create classes first
                </Link>
                .
              </p>
            ) : null}
          </SectionCard>

          <SectionCard
            icon={UsersRound}
            title="Parents & guardians"
            description="Each guardian gets a login. If the email already belongs to a parent here, that account is reused for siblings."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setParents((prev) => [...prev, { ...EMPTY_PARENT, isPrimary: false, relationship: "FATHER" }])}
              >
                <Plus data-icon="inline-start" />
                Add guardian
              </Button>
            }
          >
            <div className="space-y-4">
              {parents.map((p, index) => (
                <div key={index} className="rounded-xl border border-border bg-muted/30 p-4">
                  <div className="mb-4 flex flex-wrap items-center gap-3">
                    <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                      {index + 1}
                    </span>
                    <p className="flex-1 text-sm font-medium">Guardian {index + 1}</p>
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox checked={p.isPrimary} onCheckedChange={(v) => updateParent(index, { isPrimary: Boolean(v) })} />
                      Primary contact
                    </label>
                    {parents.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove guardian ${index + 1}`}
                        onClick={() => setParents((prev) => prev.filter((_, i) => i !== index))}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                  <FieldGrid>
                    <FormField label="Relationship">
                      <NativeSelect
                        className="w-full"
                        value={p.relationship}
                        onChange={(e) => updateParent(index, { relationship: e.target.value as ParentForm["relationship"] })}
                      >
                        {RELATIONSHIPS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </FormField>
                    <FormField label="Phone">
                      <Input required type="tel" value={p.phoneNumber} onChange={(e) => updateParent(index, { phoneNumber: e.target.value })} />
                    </FormField>
                    <FormField label="First name">
                      <Input required value={p.firstName} onChange={(e) => updateParent(index, { firstName: e.target.value })} />
                    </FormField>
                    <FormField label="Last name">
                      <Input required value={p.lastName} onChange={(e) => updateParent(index, { lastName: e.target.value })} />
                    </FormField>
                    <FormField label="Email (login)">
                      <Input required type="email" value={p.email} onChange={(e) => updateParent(index, { email: e.target.value })} />
                    </FormField>
                    <FormField label="Password">
                      <PasswordInput
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={p.password}
                        onChange={(e) => updateParent(index, { password: e.target.value })}
                      />
                    </FormField>
                  </FieldGrid>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>

        {/* Summary */}
        <aside className="xl:sticky xl:top-4">
          <Card className="gap-0 py-0">
            <div className="flex flex-col items-center gap-3 border-b border-border px-5 py-6 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-xl font-semibold text-primary">
                {fullName ? initials(fullName) : <GraduationCap className="size-7" strokeWidth={1.5} />}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{fullName || "New student"}</p>
                <p className="truncate text-sm text-muted-foreground">{form.email || "No email yet"}</p>
              </div>
            </div>
            <dl className="space-y-2.5 px-5 py-4 text-sm">
              <SummaryRow label="Class" value={selectedClass?.className} />
              <SummaryRow label="Section" value={selectedSection?.sectionName} />
              <SummaryRow label="Roll no." value={form.rollNumber} />
              <SummaryRow label="Guardians" value={String(parents.length)} />
            </dl>
            <div className="space-y-2 border-t border-border bg-muted/40 px-5 py-4">
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : <UserPlus data-icon="inline-start" />}
                {submitting ? "Admitting…" : "Admit student"}
              </Button>
              <Button type="button" variant="ghost" className="w-full" nativeButton={false} render={<Link to={directoryPath} />}>
                Cancel
              </Button>
              <p className="pt-1 text-center text-xs text-muted-foreground">
                Fee dues are created from the class fee plan.
              </p>
            </div>
          </Card>
        </aside>
      </form>
    </PageStack>
  );
}

function SummaryRow({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={value ? "truncate font-medium" : "text-muted-foreground"}>{value || "—"}</dd>
    </div>
  );
}
