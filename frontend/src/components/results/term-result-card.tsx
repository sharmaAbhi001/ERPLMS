import { useSay } from "@/lib/words";
import { formatDate } from "@/lib/format";
import { useState } from "react";
import { CalendarDays, ChevronDown, FileBadge } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { GradeBadge } from "@/components/results/grade-badge";
import { ScoreRing } from "@/components/results/score-ring";
import { gradeTone, type ExamScore, type PaperScore, type TermScore } from "@/lib/results";
import { cn } from "@/lib/utils";

function marksLabel(obtained: number, total: number) {
  return `${obtained % 1 === 0 ? obtained : obtained.toFixed(1)} / ${total}`;
}

/**
 * One paper row.
 *
 * The marks bar doubles as the mobile read: on a narrow screen the numbers alone are
 * hard to scan, so the fill length carries the same information at a glance.
 */
function PaperRow({ paper }: { paper: PaperScore }) {
  const w = useSay();
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_9rem_5rem_3.5rem] sm:gap-x-4 sm:px-4">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{paper.paperName}</p>
        <p className="text-xs text-muted-foreground sm:hidden">
          {marksLabel(paper.obtained, paper.total)} · {w("pass {{marks}}", { marks: paper.passing })}
        </p>
      </div>

      <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none",
              paper.passed ? "bg-success" : "bg-destructive",
            )}
            style={{ width: `${Math.max(2, Math.min(100, paper.percentage))}%` }}
          />
        </div>
      </div>

      <p className="hidden text-sm tabular-nums sm:block sm:text-right">
        {marksLabel(paper.obtained, paper.total)}
      </p>

      <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 sm:col-start-4">
        <GradeBadge grade={paper.grade} />
      </div>
    </div>
  );
}

function ExamBlock({ exam }: { exam: ExamScore }) {
  return (
    <div className="border-t border-border/70 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-muted/40 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <FileBadge className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
          <p className="truncate text-sm font-medium">{exam.examName}</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {exam.examDate ? (
            <span className="hidden items-center gap-1 sm:inline-flex">
              <CalendarDays className="size-3" strokeWidth={1.75} />
              {formatDate(exam.examDate)}
            </span>
          ) : null}
          <span className="tabular-nums">{marksLabel(exam.obtained, exam.total)}</span>
          <GradeBadge grade={exam.grade} />
        </div>
      </div>
      <div className="divide-y divide-border/60">
        {exam.papers.map((paper) => (
          <PaperRow key={paper.id} paper={paper} />
        ))}
      </div>
    </div>
  );
}

/**
 * A whole term, collapsed to its headline until opened.
 *
 * Terms stack on a phone, so the closed state has to answer "how did the term go?" on
 * its own -- hence the ring, the marks and the grade all sit in the trigger.
 */
export function TermResultCard({
  term,
  index,
  defaultOpen,
}: {
  term: TermScore;
  index: number;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen ?? index === 0);
  const w = useSay();

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="group/term overflow-hidden rounded-xl border border-border bg-card shadow-xs transition-shadow hover:shadow-sm"
    >
      <CollapsibleTrigger className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-4 sm:p-4">
        <ScoreRing
          percentage={term.percentage}
          tone={gradeTone(term.grade)}
          size="sm"
          caption={term.grade}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-base font-semibold tracking-tight">
            {term.termName}
          </p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {w(term.exams.length === 1 ? "{{n}} exam" : "{{n}} exams", { n: term.exams.length })} ·{" "}
            {w(term.papersCount === 1 ? "{{n}} subject paper" : "{{n}} subject papers", { n: term.papersCount })} ·{" "}
            <span className="tabular-nums">{marksLabel(term.obtained, term.total)}</span>
          </p>
        </div>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[open]/term:rotate-180 motion-reduce:transition-none"
          strokeWidth={1.75}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden border-t border-border transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        {term.exams.map((exam) => (
          <ExamBlock key={exam.examId} exam={exam} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
