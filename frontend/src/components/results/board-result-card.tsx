import { useSay } from "@/lib/words";
import { formatDate } from "@/lib/format";
import type { ReactNode } from "react";
import { Award, ExternalLink, Landmark } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { GradeBadge } from "@/components/results/grade-badge";
import { ScoreRing } from "@/components/results/score-ring";
import {
  BOARD_LEVEL_LABEL,
  BOARD_LEVEL_SHORT,
  boardResultTone,
  divisionFor,
  gradeFor,
  gradeTone,
  num,
  type BoardResult,
} from "@/lib/results";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<BoardResult["resultStatus"], string> = {
  PASS: "Passed",
  FAIL: "Not qualified",
  COMPARTMENT: "Compartment",
  AWAITED: "Result awaited",
};

function Meta({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </p>
      <p className="mt-0.5 truncate text-sm font-medium tabular-nums">{value || "—"}</p>
    </div>
  );
}

/**
 * A board marksheet as the family receives it.
 *
 * Board results are not scored by this ERP -- the board declares them -- so the card
 * reads as a document: issuing body, roll number, subject table, and the board's own
 * division and status verbatim rather than anything recomputed here.
 */
export function BoardResultCard({
  result,
  actions,
  className,
}: {
  result: BoardResult;
  actions?: ReactNode;
  className?: string;
}) {
  const percentage = num(result.percentage);
  const w = useSay();
  const obtained = num(result.obtainedMarks);
  const total = num(result.totalMarks);
  const cgpa = result.cgpa == null ? null : num(result.cgpa);
  const awaited = result.resultStatus === "AWAITED";
  const subjects = Array.isArray(result.subjects) ? result.subjects : [];

  return (
    <article
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card shadow-xs",
        className,
      )}
    >
      <header className="flex flex-wrap items-start gap-3 border-b border-border bg-gradient-to-br from-primary/8 to-transparent p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Landmark className="size-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-heading text-base font-semibold tracking-tight">
              {w(BOARD_LEVEL_LABEL[result.boardLevel])}
            </h3>
            <Badge variant="secondary" className="tabular-nums">
              {result.examYear}
            </Badge>
            <StatusBadge tone={boardResultTone(result.resultStatus)}>
              {w(STATUS_LABEL[result.resultStatus])}
            </StatusBadge>
          </div>
          <p className="mt-1 truncate text-sm text-muted-foreground">
            {result.boardName}
            {result.stream ? ` · ${result.stream}` : ""}
            {result.student ? ` · ${result.student.firstName} ${result.student.lastName}` : ""}
          </p>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>

      <div className="flex flex-wrap items-center gap-4 border-b border-border p-4 sm:gap-6">
        {awaited ? (
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Award className="size-5" strokeWidth={1.75} />
            {w("The board has not declared this result yet.")}
          </div>
        ) : (
          <>
            <ScoreRing
              percentage={percentage}
              tone={gradeTone(gradeFor(percentage))}
              size="lg"
              caption={w(BOARD_LEVEL_SHORT[result.boardLevel])}
              label={`${w(BOARD_LEVEL_LABEL[result.boardLevel])}: ${percentage}%`}
            />
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <Meta label={w("Marks")} value={`${obtained} / ${total}`} />
              <Meta label={w("Division")} value={result.division ?? divisionFor(percentage)} />
              <Meta label={w("CGPA")} value={cgpa == null ? "—" : cgpa.toFixed(2)} />
              <Meta label={w("Roll no.")} value={result.rollNumber} />
              <Meta label={w("Registration")} value={result.registrationNumber ?? "—"} />
              <Meta
                label={w("Declared")}
                value={result.declaredAt ? formatDate(result.declaredAt) : "—"}
              />
            </div>
          </>
        )}
      </div>

      {subjects.length ? (
        <div className="divide-y divide-border/60">
          {subjects.map((subject, i) => {
            const subjectPct = subject.maxMarks
              ? Math.round((subject.obtainedMarks / subject.maxMarks) * 1000) / 10
              : 0;
            const grade = subject.grade || gradeFor(subjectPct);
            return (
              <div
                key={`${subject.subjectCode}-${i}`}
                className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_9rem_6rem_3.5rem] sm:gap-x-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{subject.subjectName}</p>
                  <p className="text-xs text-muted-foreground">
                    {subject.subjectCode}
                    <span className="sm:hidden">
                      {" "}
                      · {subject.obtainedMarks} / {subject.maxMarks}
                    </span>
                  </p>
                </div>
                <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out motion-reduce:transition-none"
                      style={{ width: `${Math.max(2, Math.min(100, subjectPct))}%` }}
                    />
                  </div>
                </div>
                <p className="hidden text-sm tabular-nums sm:block sm:text-right">
                  {subject.obtainedMarks} / {subject.maxMarks}
                </p>
                <div className="col-start-2 row-start-1 flex justify-end sm:col-start-4">
                  <GradeBadge grade={grade} />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {result.remarks || result.certificateUrl ? (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-4 py-3">
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {result.remarks}
          </p>
          {result.certificateUrl ? (
            <a
              href={result.certificateUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <ExternalLink className="size-3.5" strokeWidth={1.75} />
              {w("Marksheet")}
            </a>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}
