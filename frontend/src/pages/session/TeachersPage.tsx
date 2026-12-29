import { useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { CountLabel, FieldGrid, FormDialog, PageStack, PersonCell, SearchInput } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { apiGet, apiPost, apiPut, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { classAndSection } from "@/lib/class-name";
import { bySubject, classesOf, type Teacher } from "@/lib/teachers";
import { useApi } from "@/lib/use-api";
import { EMPTY_TEACHER_FORM, PersonFields } from "./ModulePages";
import type { SessionCtx } from "./session-ctx";

type Subject = { id: number; subjectName: string };
const people = (n: number) => `${n} ${n === 1 ? "teacher" : "teachers"}`;
const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** Who teaches what in this school. A teacher of two subjects is listed under both. */
export function TeachersPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const canEdit = useAuth().hasPermission("school.teachers.manage");
  const teachers = useApi<Teacher[]>(`/teachers?schoolId=${schoolId}`);
  const subjects = useApi<Subject[]>(`/subjects?schoolId=${schoolId}`);
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("");
  const [dialog, setDialog] = useState<"add" | "assign" | null>(null);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [form, setForm] = useState(EMPTY_TEACHER_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (teachers.error) return <LoadError what="teachers" onRetry={teachers.retry} />;
  const all = teachers.data;
  if (!all) return <PageStack><LoadingBlock className="h-16" /><LoadingBlock className="h-72" /></PageStack>;

  const text = query.trim().toLowerCase();
  const found = all.filter((t) => `${t.firstName} ${t.lastName} ${t.email} ${t.designation}`.toLowerCase().includes(text));
  const everyGroup = bySubject(all);
  const groups = bySubject(found).filter((g) => !only || String(g.id ?? "none") === only);
  const shown = new Set(groups.flatMap((g) => g.teachers.map((t) => t.id))).size;
  const without = all.filter((t) => !t.subjects.length).length;
  const nobody = (subjects.data ?? []).filter((s) => !everyGroup.some((g) => g.id === s.id));

  const close = () => { setDialog(null); setEditing(null); setError(null); };
  const openAdd = () => { setPicked([]); setForm(EMPTY_TEACHER_FORM); setError(null); setDialog("add"); };
  const openEdit = (t: Teacher) => { setPicked(t.subjects.map((s) => s.id)); setError(null); setEditing(t); };

  async function save(e: FormEvent, work: () => Promise<unknown>, done: string) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await work();
      toast.add({ title: done, type: "success" });
      close();
      teachers.retry();
    } catch (err) {
      setError(errorText(err, "Could not save. Try again."));
    } finally {
      setSaving(false);
    }
  }

  const teaching = new Set(editing?.teacherSubjectAssignments.map((a) => a.subject.id) ?? []);
  const subjectPicker = (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Subjects</legend>
      {subjects.data?.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {subjects.data.map((s) => {
            const locked = teaching.has(s.id);
            return (
              <label key={s.id} className="flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm">
                <Checkbox checked={picked.includes(s.id)} disabled={locked} onCheckedChange={(on) => setPicked(on ? [...picked, s.id] : picked.filter((x) => x !== s.id))} />
                <span>{s.subjectName}{locked ? <span className="block text-xs text-muted-foreground">Teaches it in a class</span> : null}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">This school has no subjects yet. Add them on the Subjects page first.</p>
      )}
    </fieldset>
  );

  return (
    <PageStack>
      <PageTitle
        title="Teachers"
        summary={!all.length ? "No teachers yet" : `${people(all.length)}. ${without ? `${without} ${without === 1 ? "has" : "have"} no subject yet.` : "Everyone has a subject."}`}
        action={canEdit ? (
          <div className="flex flex-wrap gap-3">
            {all.length ? <PortalButton onClick={() => setDialog("assign")}>Assign to class</PortalButton> : null}
            <PortalButton main onClick={openAdd}>Add teacher</PortalButton>
          </div>
        ) : undefined}
      />
      {!all.length ? (
        <PageMessage title="No teachers yet" text="Add a teacher to give them a login, their subjects and their classes." action={canEdit ? <PortalButton onClick={openAdd}>Add the first teacher</PortalButton> : undefined} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput value={query} onChange={setQuery} placeholder="Search a name or email" />
            <NativeSelect aria-label="Subject" value={only} onChange={(e) => setOnly(e.target.value)}>
              <option value="">All subjects</option>
              {everyGroup.map((g) => <option key={g.id ?? "none"} value={g.id ?? "none"}>{g.name} ({g.teachers.length})</option>)}
            </NativeSelect>
            <CountLabel count={shown} noun="teacher" />
          </div>
          {groups.length ? groups.map((g) => (
            <SectionCard key={g.id ?? "none"} title={g.name} note={g.id ? people(g.teachers.length) : `${people(g.teachers.length)}. Choose their subjects so they show in the right group.`}>
              <ul className="divide-y border-t">
                {g.teachers.map((t) => {
                  const classes = classesOf(t, g.id, academicYearId);
                  const heads = t.classTeacherAssignments.filter((c) => c.academicYearId === academicYearId);
                  return (
                    <li key={t.id} className="grid items-center gap-x-6 gap-y-2 px-5 py-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_10rem]">
                      <div className="min-w-0"><PersonCell name={`${t.firstName} ${t.lastName}`} sub={t.phoneNumber && t.phoneNumber !== "0" ? `${t.designation}, ${t.phoneNumber}` : t.designation} /></div>
                      <p className="min-w-0 text-[13px] text-muted-foreground">{classes.length ? classes.join(", ") : g.id ? "No class this year" : ""}</p>
                      <div className={heads.length ? "flex flex-wrap gap-1" : "hidden lg:block"}>{heads.map((h) => <StatusPill key={h.id} tone="success">Class teacher, {classAndSection(h.class.className, h.section.sectionName)}</StatusPill>)}</div>
                      {canEdit ? <PortalButton aria-label={`Change subjects of ${t.firstName} ${t.lastName}`} onClick={() => openEdit(t)}>{g.id ? "Change subjects" : "Choose subjects"}</PortalButton> : null}
                    </li>
                  );
                })}
              </ul>
            </SectionCard>
          )) : <PageMessage title="No teacher matches" text="Try another name or choose all subjects." action={<PortalButton onClick={() => { setQuery(""); setOnly(""); }}>Show everyone</PortalButton>} />}
          {!text && !only && nobody.length ? (
            <SectionCard title="Subjects without a teacher" note="Choose one of these for a teacher to fill the gap.">
              <div className="flex flex-wrap gap-2 px-5 pb-5">{nobody.map((s) => <StatusPill key={s.id} tone="warning">{s.subjectName}</StatusPill>)}</div>
            </SectionCard>
          ) : null}
        </>
      )}

      <FormDialog open={dialog === "add"} onOpenChange={(v) => !v && close()} title="Add teacher" description="They join this school and get a login with the Teacher role." onSubmit={(e) => save(e, () => apiPost("/teachers", { schoolId, ...form, subjectIds: picked }), "Teacher added")} submitLabel={saving ? "Adding…" : "Add teacher"} saving={saving} error={error} size="lg">
        <PersonFields form={form} setForm={setForm} />
        {subjectPicker}
      </FormDialog>
      <FormDialog open={Boolean(editing)} onOpenChange={(v) => !v && close()} title={editing ? `Subjects of ${editing.firstName} ${editing.lastName}` : "Subjects"} description="They are listed under each subject you choose." onSubmit={(e) => save(e, () => apiPut(`/teachers/${editing!.id}/subjects`, { subjectIds: picked }), "Subjects saved")} submitLabel={saving ? "Saving…" : "Save subjects"} saving={saving} error={error}>
        {subjectPicker}
      </FormDialog>
      <TeacherAssignDialog open={dialog === "assign"} onOpenChange={(v) => { if (!v) { close(); teachers.retry(); } }} schoolId={schoolId} academicYearId={academicYearId} teachers={all} />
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
