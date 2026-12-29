import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FormDialog, PageStack } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { ChildPicker, useChild } from "@/components/portal/child";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiPost } from "@/lib/api";
import { dayText, sortHomework, type Course, type Homework, type Learning, type Quiz } from "@/lib/family";
import { today } from "@/lib/school-calendar";
import { useApi } from "@/lib/use-api";
import type { SessionCtx } from "@/pages/session/session-ctx";

/** Lessons, homework and quizzes. The student does the work here; a parent only looks. */
export function FamilyLearningPage() {
  const { t } = useTranslation();
  const { portal, academicYearId } = useOutletContext<SessionCtx>();
  const [child, choose] = useChild(portal);
  const { data, error, loading, retry } = useApi<Learning>(`/portal/learning?studentId=${child?.studentId ?? 0}&academicYearId=${academicYearId}`);
  const canDo = portal?.kind === "student";
  const work = data ? sortHomework(data.courses) : [];
  const todo = work.filter((h) => h.state === "TODO").length;
  return (
    <PageStack>
      <PageTitle
        title={t("learning.title")}
        summary={data?.courses.length ? (todo ? t("learning.todo", { count: todo }) : t("learning.nothingTodo")) : undefined}
        action={<ChildPicker list={portal?.children ?? []} value={child?.studentId ?? null} onChange={choose} />}
      />
      {!child ? <PageMessage title={t("family.noChild")} text={t("family.noChildText")} />
        : error ? <LoadError what={t("learning.what")} onRetry={retry} />
        : loading || !data ? <LoadingBlock className="h-96" />
        : !data.courses.length ? <PageMessage title={t("learning.empty")} text={t("learning.emptyText")} />
        : <Work key={child.studentId} data={data} work={work} canDo={canDo} onChange={retry} />}
    </PageStack>
  );
}

function Work({ data, work, canDo, onChange }: { data: Learning; work: Array<Homework & { course: string }>; canDo: boolean; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const [writing, setWriting] = useState<Homework | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const now = today();
  const quizzes = data.courses.flatMap((c) => c.quizzes.map((q) => ({ ...q, course: c.title })));
  const pill = (h: Homework) =>
    h.state === "MARKED" ? <StatusPill tone="success">{t("learning.marked", { marks: h.marks, max: h.maxMarks })}</StatusPill>
    : h.state === "HANDED_IN" ? <StatusPill tone="neutral">{t("learning.handedIn")}</StatusPill>
    : h.dueDate && h.dueDate < now ? <StatusPill tone="danger">{t("learning.lateNow")}</StatusPill>
    : <StatusPill tone="warning">{t("learning.toDo")}</StatusPill>;

  return (
    <>
      <SectionCard title={t("learning.homework")} note={work.length ? undefined : t("learning.noHomework")}>
        {work.length ? (
          <ul className="divide-y border-t">
            {work.map((h, i) => (
              <li key={h.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-sm font-medium break-words">{h.title}</p>
                  <p className="text-[13px] text-muted-foreground">{h.dueDate ? t("learning.courseBy", { course: h.course, date: dayText(h.dueDate, i18n.language) }) : h.course}</p>
                  {h.instructions ? <p className="mt-1 text-sm whitespace-pre-wrap">{h.instructions}</p> : null}
                  {h.answer && !canDo ? <p className="mt-2 border-l-2 pl-3 text-sm whitespace-pre-wrap text-muted-foreground">{h.answer}</p> : null}
                </div>
                {pill(h)}
                {canDo && h.state !== "MARKED" ? (
                  <PortalButton main={i === 0 && h.state === "TODO"} aria-label={`${h.state === "TODO" ? t("learning.write") : t("learning.change")}: ${h.title}`} onClick={() => setWriting(h)}>
                    {h.state === "TODO" ? t("learning.write") : t("learning.change")}
                  </PortalButton>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </SectionCard>

      {quizzes.length ? (
        <SectionCard title={t("learning.quizzes")} note={canDo ? t("learning.quizNote") : undefined}>
          <ul className="divide-y border-t">
            {quizzes.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-sm font-medium break-words">{q.title}</p>
                  <p className="text-[13px] text-muted-foreground">{q.course}, {t("learning.questions", { count: q.outOf })}</p>
                </div>
                {q.best === null ? <StatusPill tone="neutral">{t("learning.notTried")}</StatusPill> : <StatusPill tone="success">{t("learning.best", { score: q.best, max: q.outOf })}</StatusPill>}
                {canDo && q.outOf ? <PortalButton aria-label={`${q.tries ? t("learning.again") : t("learning.start")}: ${q.title}`} onClick={() => setQuiz(q)}>{q.tries ? t("learning.again") : t("learning.start")}</PortalButton> : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      {data.courses.map((c) => <Lessons key={c.id} course={c} enrollmentId={data.enrollmentId!} canDo={canDo} onChange={onChange} />)}

      {writing ? <Answer homework={writing} enrollmentId={data.enrollmentId!} onClose={() => setWriting(null)} onDone={onChange} /> : null}
      {quiz ? <TakeQuiz quiz={quiz} enrollmentId={data.enrollmentId!} onClose={(tried) => { setQuiz(null); if (tried) onChange(); }} /> : null}
    </>
  );
}

function Lessons({ course, enrollmentId, canDo, onChange }: { course: Course; enrollmentId: number; canDo: boolean; onChange: () => void }) {
  const { t } = useTranslation();
  // Kept here so marking a lesson does not close the one being read.
  const [marked, setMarked] = useState<number[]>([]);
  const lessons = course.parts.flatMap((p) => p.lessons);
  const isDone = (l: { id: number; done: boolean }) => l.done || marked.includes(l.id);
  const done = lessons.filter(isDone).length;

  async function finish(lessonId: number) {
    try {
      await apiPost("/lms/progress", { lessonId, studentEnrollmentId: enrollmentId });
      setMarked((m) => [...m, lessonId]);
      toast.add({ title: t("learning.lessonSaved"), type: "success" });
    } catch (e) {
      toast.add({ title: e instanceof Error ? e.message : t("learning.failed"), type: "error" });
      onChange();
    }
  }
  return (
    <SectionCard title={course.title} note={lessons.length ? t("learning.lessonsDone", { done, total: lessons.length }) : t("learning.noLessons")}>
      {course.parts.filter((p) => p.lessons.length).map((p) => (
        <div key={p.id} className="border-t">
          <h3 className="px-5 pt-4 pb-1 text-[13px] font-medium text-muted-foreground">{p.title}</h3>
          <ul>
            {p.lessons.map((l) => (
              <li key={l.id}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer items-center gap-3 px-5 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                    <span className="min-w-0 flex-1 break-words">{l.title}</span>
                    {isDone(l) ? <StatusPill tone="success">{t("learning.done")}</StatusPill> : <span className="text-[13px] font-normal text-muted-foreground group-open:hidden">{t("learning.open")}</span>}
                  </summary>
                  <div className="grid justify-items-start gap-3 px-5 pt-1 pb-4">
                    <p className="max-w-prose text-sm leading-6 whitespace-pre-wrap">{l.content || t("learning.noText")}</p>
                    {l.link ? <a href={l.link} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-4">{t("learning.openLink")}</a> : null}
                    {canDo && !isDone(l) ? <PortalButton onClick={() => void finish(l.id)}>{t("learning.markDone")}</PortalButton> : null}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </SectionCard>
  );
}

function Answer({ homework, enrollmentId, onClose, onDone }: { homework: Homework; enrollmentId: number; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(homework.answer ?? "");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setProblem(t("learning.writeFirst"));
    setSaving(true);
    setProblem(null);
    try {
      await apiPost("/lms/assignments/submit", { assignmentId: homework.id, studentEnrollmentId: enrollmentId, content: text.trim() });
      toast.add({ title: t("learning.sent"), type: "success" });
      onClose();
      onDone();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : t("learning.failed"));
      setSaving(false);
    }
  }
  return (
    <FormDialog open onOpenChange={(v) => !v && onClose()} title={homework.title} description={homework.instructions ?? t("learning.answerHelp")} onSubmit={send} submitLabel={saving ? t("learning.sending") : t("learning.handIn")} saving={saving} error={problem} size="lg">
      <FormField label={t("learning.yourAnswer")}><Textarea className="min-h-40" rows={10} maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} /></FormField>
    </FormDialog>
  );
}

function TakeQuiz({ quiz, enrollmentId, onClose }: { quiz: Quiz; enrollmentId: number; onClose: (tried: boolean) => void }) {
  const { t } = useTranslation();
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<{ score: number; right: boolean[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function check(e: FormEvent) {
    e.preventDefault();
    if (result) return onClose(true);
    if (Object.keys(answers).length < quiz.questions.length) return setProblem(t("learning.answerAll"));
    setSaving(true);
    setProblem(null);
    try {
      const r = await apiPost<{ score: number | string; right: boolean[] }>("/lms/quizzes/attempt", { quizId: quiz.id, studentEnrollmentId: enrollmentId, answers: quiz.questions.map((_, i) => answers[i]) });
      setResult({ score: Number(r.score), right: r.right });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : t("learning.failed"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <FormDialog open onOpenChange={(v) => !v && onClose(Boolean(result))} title={quiz.title} description={t("learning.quizHelp")} onSubmit={check} submitLabel={result ? t("learning.close") : saving ? t("learning.checking") : t("learning.check")} saving={saving} error={problem} size="lg">
      {result ? <p role="status" className="rounded-[8px] bg-success-soft px-4 py-3 text-sm font-medium text-success-foreground">{t("learning.score", { score: result.score, max: quiz.questions.length })}</p> : null}
      {quiz.questions.map((q, i) => (
        <fieldset key={i} disabled={Boolean(result)} className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">{i + 1}. {q.prompt}</legend>
          {q.options.map((o, j) => (
            <label key={j} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[8px] border px-3 text-sm has-checked:border-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring">
              <input type="radio" name={`q${i}`} className="size-4 accent-current" checked={answers[i] === j} onChange={() => setAnswers({ ...answers, [i]: j })} />
              {o}
            </label>
          ))}
          {result ? <div><StatusPill tone={result.right[i] ? "success" : "danger"}>{result.right[i] ? t("learning.right") : t("learning.wrong")}</StatusPill></div> : null}
        </fieldset>
      ))}
    </FormDialog>
  );
}
