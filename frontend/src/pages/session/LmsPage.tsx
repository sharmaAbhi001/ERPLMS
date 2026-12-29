import { useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { BookOpen, FileQuestion, Layers, NotebookPen, Plus, Users } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { FormField } from "@/components/form-field";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { CardGridSkeleton, CodeChip, FieldGrid, FormDialog, PageStack, TableEmpty } from "@/components/data-kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import type { SessionCtx } from "./session-ctx";
import { useAuth } from "@/lib/auth";
import type { ClassOption } from "./students-types";

type Course = {
  id: number;
  title: string;
  code: string;
  modules: Array<{ id: number; title: string; lessons: Array<{ id: number; title: string }> }>;
  _count?: { enrollments: number };
};

export function LmsPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const canManage = useAuth().hasPermission("school.lms.manage");
  const [courses, setCourses] = useState<Course[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [classId, setClassId] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyCourse, setBusyCourse] = useState<number | null>(null);

  async function load() {
    const [c, cl] = await Promise.all([
      apiGet<Course[]>(`/lms/courses?schoolId=${schoolId}&academicYearId=${academicYearId}`),
      // Students and parents cannot read the class list (a staff surface); they only need courses.
      apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`).catch(() => [] as ClassOption[]),
    ]);
    setCourses(c);
    setClasses(cl);
    if (!classId && cl[0]) setClassId(String(cl[0].id));
  }
  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [schoolId, academicYearId]);

  async function createCourse(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiPost("/lms/courses", { schoolId, academicYearId, title, code, classId: classId ? Number(classId) : null });
      setTitle("");
      setCode("");
      setOpen(false);
      toast.add({ title: "Course created", type: "success" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the course");
    } finally {
      setSaving(false);
    }
  }

  async function run(courseId: number, action: () => Promise<unknown>, success?: string) {
    setBusyCourse(courseId);
    try {
      await action();
      if (success) toast.add({ title: success, type: "success" });
    } catch (err) {
      toast.add({ title: err instanceof ApiError ? err.message : "Something went wrong", type: "error" });
    } finally {
      setBusyCourse(null);
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.lms}
        title="Learning"
        description="Online courses with lessons, assignments and quizzes, enrolled by class."
        actions={
          canManage ? (
            <Button onClick={() => setOpen(true)}>
              <Plus data-icon="inline-start" />
              New course
            </Button>
          ) : undefined
        }
      />

      {loading ? (
        <CardGridSkeleton count={4} className="md:grid-cols-2 xl:grid-cols-3" height="h-44" />
      ) : !courses.length ? (
        <Card className="py-0">
          <TableEmpty
            icon={BookOpen}
            title="No courses yet"
            description={canManage ? "Create a course, add lessons, then enrol a whole class in one step." : "Courses from your teachers will appear here."}
            action={
              canManage ? <Button size="sm" onClick={() => setOpen(true)}>
                <Plus data-icon="inline-start" />
                New course
              </Button> : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {courses.map((c) => {
            const lessons = c.modules.reduce((sum, m) => sum + m.lessons.length, 0);
            const busy = busyCourse === c.id;
            return (
              <Card key={c.id} className="gap-0 py-0">
                <div className="flex items-start gap-3 p-5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <BookOpen className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{c.title}</p>
                    <div className="mt-1">
                      <CodeChip>{c.code}</CodeChip>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 border-y border-border text-center">
                  <Figure icon={Layers} label="Modules" value={c.modules.length} />
                  <Figure icon={NotebookPen} label="Lessons" value={lessons} />
                  <Figure icon={Users} label="Enrolled" value={c._count?.enrollments ?? 0} />
                </div>
                {c.modules.length ? (
                  <ul className="space-y-1 px-5 pt-4 text-sm">
                    {c.modules.slice(0, 3).map((m) => (
                      <li key={m.id} className="flex justify-between gap-2">
                        <span className="truncate">{m.title}</span>
                        <span className="text-xs text-muted-foreground">{m.lessons.length} lessons</span>
                      </li>
                    ))}
                    {c.modules.length > 3 ? (
                      <li className="text-xs text-muted-foreground">+{c.modules.length - 3} more modules</li>
                    ) : null}
                  </ul>
                ) : null}
                {canManage ? (
                <div className="mt-auto flex flex-wrap gap-2 p-5">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        c.id,
                        async () => {
                          await apiPost("/lms/enroll-class", {
                            courseId: c.id,
                            classId: Number(classId || classes[0]?.id),
                            academicYearId,
                          });
                          await load();
                        },
                        "Class enrolled",
                      )
                    }
                  >
                    <Users data-icon="inline-start" />
                    Enrol class
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(c.id, async () => {
                        const mod = await apiPost<{ id: number }>("/lms/modules", { courseId: c.id, title: "Module 1" });
                        await apiPost("/lms/lessons", {
                          moduleId: mod.id,
                          title: "Lesson 1",
                          lessonType: "ARTICLE",
                          content: "Welcome to the course.",
                        });
                        await load();
                      }, "Sample lesson added")
                    }
                  >
                    Sample lesson
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        c.id,
                        () =>
                          apiPost("/lms/assignments", {
                            courseId: c.id,
                            title: "Homework 1",
                            instructions: "Complete the lesson notes.",
                            maxMarks: 20,
                          }),
                        "Assignment created",
                      )
                    }
                  >
                    <NotebookPen data-icon="inline-start" />
                    Assignment
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        c.id,
                        () =>
                          apiPost("/lms/quizzes", {
                            courseId: c.id,
                            title: "Quick check",
                            questions: [{ prompt: "2 + 2 = ?", options: ["3", "4", "5"], correctIndex: 1 }],
                          }),
                        "Quiz created",
                      )
                    }
                  >
                    <FileQuestion data-icon="inline-start" />
                    Quiz
                  </Button>
                </div>
                ) : <div className="h-5" />}
              </Card>
            );
          })}
        </div>
      )}

      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="New course"
        description="The class you pick is used when you press Enrol class on the course."
        submitLabel="Create course"
        saving={saving}
        error={error}
        onSubmit={createCourse}
      >
        <FieldGrid>
          <FormField label="Course title" className="sm:col-span-2">
            <Input placeholder="e.g. Class 8 Science" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </FormField>
          <FormField label="Code">
            <Input placeholder="SCI8" value={code} onChange={(e) => setCode(e.target.value)} required />
          </FormField>
          <FormField label="Class">
            <NativeSelect className="w-full" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((cl) => (
                <option key={cl.id} value={cl.id}>
                  {cl.className}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </FieldGrid>
      </FormDialog>
    </PageStack>
  );
}

function Figure({ icon: Icon, label, value }: { icon: typeof Layers; label: string; value: number }) {
  return (
    <div className="border-r border-border px-2 py-3 last:border-r-0">
      <p className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
        <Icon className="size-3" />
        {label}
      </p>
      <p className="text-base font-semibold tabular-nums">{value}</p>
    </div>
  );
}
