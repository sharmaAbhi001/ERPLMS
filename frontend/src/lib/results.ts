/**
 * Results domain: the two kinds of result a family sees in this ERP.
 *
 * 1. **Term results** -- produced inside the school. Exams carry a term, papers carry
 *    marks, and `ExamResult` rows land per paper. The portal therefore has to roll
 *    paper -> exam -> term itself; the API deliberately returns the flat rows.
 * 2. **Board results** -- Class 10 / Class 12 marksheets declared by CBSE / ICSE / a
 *    state board. These arrive as a whole document and are stored as published.
 */

export type BoardLevel = "CLASS_10" | "CLASS_12";
export type BoardResultStatus = "PASS" | "FAIL" | "COMPARTMENT" | "AWAITED";

export type BoardSubject = {
  subjectCode: string;
  subjectName: string;
  maxMarks: number;
  obtainedMarks: number;
  grade?: string | null;
};

export type BoardResult = {
  id: number;
  schoolId: number;
  studentId: number;
  boardName: string;
  boardLevel: BoardLevel;
  stream?: string | null;
  examYear: number;
  rollNumber: string;
  registrationNumber?: string | null;
  subjects: BoardSubject[];
  totalMarks: string | number;
  obtainedMarks: string | number;
  percentage: string | number;
  cgpa?: string | number | null;
  division?: string | null;
  resultStatus: BoardResultStatus;
  certificateUrl?: string | null;
  remarks?: string | null;
  declaredAt?: string | null;
  publishedAt?: string | null;
  student?: {
    id: number;
    firstName: string;
    lastName: string;
    admissionNumber?: string | null;
  };
};

export type ExamResultRow = {
  id: number;
  obtainedMarks: string | number;
  totalMarks: string | number;
  percentage: string | number;
  grade?: string | null;
  remarks?: string | null;
  resultStatus: string;
  submission?: {
    exam?: {
      id: number;
      examName: string;
      examCode?: string;
      examDate?: string;
      termId?: number | null;
      term?: { id: number; termName: string; termCode?: string } | null;
      class?: { id: number; className: string } | null;
    } | null;
    examPaper?: {
      id: number;
      paperName: string;
      paperCode?: string;
      totalMarks: number;
      passingMarks: number;
    } | null;
  } | null;
};

export type PaperScore = {
  id: number;
  paperName: string;
  obtained: number;
  total: number;
  passing: number;
  percentage: number;
  grade: string;
  passed: boolean;
};

export type ExamScore = {
  examId: number;
  examName: string;
  examDate?: string;
  className?: string;
  papers: PaperScore[];
  obtained: number;
  total: number;
  percentage: number;
  grade: string;
};

export type TermScore = {
  key: string;
  termId: number | null;
  termName: string;
  exams: ExamScore[];
  obtained: number;
  total: number;
  percentage: number;
  grade: string;
  papersCount: number;
};

/** Same ladder the backend applies when it grades a paper -- keep the two in step. */
export const GRADE_BANDS: Array<{ min: number; grade: string; point: number }> = [
  { min: 90, grade: "A1", point: 10 },
  { min: 80, grade: "A2", point: 9 },
  { min: 70, grade: "B1", point: 8 },
  { min: 60, grade: "B2", point: 7 },
  { min: 50, grade: "C1", point: 6 },
  { min: 40, grade: "C2", point: 5 },
  { min: 33, grade: "D", point: 4 },
  { min: 0, grade: "E", point: 0 },
];

export function gradeFor(percentage: number): string {
  return GRADE_BANDS.find((band) => percentage >= band.min)?.grade ?? "E";
}

export function gradePointFor(grade: string): number {
  return GRADE_BANDS.find((band) => band.grade === grade)?.point ?? 0;
}

/** Board-style division label, used when a board row has none recorded. */
export function divisionFor(percentage: number): string {
  if (percentage >= 60) return "First division";
  if (percentage >= 45) return "Second division";
  if (percentage >= 33) return "Third division";
  return "Not qualified";
}

export function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function pct(obtained: number, total: number): number {
  if (!total) return 0;
  return Math.round((obtained / total) * 1000) / 10;
}

export const BOARD_LEVEL_LABEL: Record<BoardLevel, string> = {
  CLASS_10: "Class 10 board",
  CLASS_12: "Class 12 board",
};

export const BOARD_LEVEL_SHORT: Record<BoardLevel, string> = {
  CLASS_10: "10th",
  CLASS_12: "12th",
};

/**
 * Roll the flat per-paper rows into term -> exam -> paper.
 *
 * Exams with no term land in a single "Other assessments" bucket rather than being
 * dropped, because `Exam.termId` is nullable and older rows predate terms entirely.
 */
export function groupResultsByTerm(rows: ExamResultRow[]): TermScore[] {
  const terms = new Map<string, TermScore>();

  for (const row of rows) {
    const exam = row.submission?.exam;
    const paper = row.submission?.examPaper;
    if (!exam || !paper) continue;

    const termId = exam.term?.id ?? exam.termId ?? null;
    const termKey = termId == null ? "untermed" : `term-${termId}`;
    let term = terms.get(termKey);
    if (!term) {
      term = {
        key: termKey,
        termId,
        termName: exam.term?.termName ?? "Other assessments",
        exams: [],
        obtained: 0,
        total: 0,
        percentage: 0,
        grade: "E",
        papersCount: 0,
      };
      terms.set(termKey, term);
    }

    let examScore = term.exams.find((e) => e.examId === exam.id);
    if (!examScore) {
      examScore = {
        examId: exam.id,
        examName: exam.examName,
        examDate: exam.examDate,
        className: exam.class?.className,
        papers: [],
        obtained: 0,
        total: 0,
        percentage: 0,
        grade: "E",
      };
      term.exams.push(examScore);
    }

    const obtained = num(row.obtainedMarks);
    const total = num(row.totalMarks) || paper.totalMarks;
    const percentage = pct(obtained, total);
    examScore.papers.push({
      id: row.id,
      paperName: paper.paperName,
      obtained,
      total,
      passing: paper.passingMarks,
      percentage,
      grade: row.grade ?? gradeFor(percentage),
      passed: obtained >= paper.passingMarks,
    });
    examScore.obtained += obtained;
    examScore.total += total;
    term.obtained += obtained;
    term.total += total;
    term.papersCount += 1;
  }

  const list = Array.from(terms.values());
  for (const term of list) {
    for (const exam of term.exams) {
      exam.percentage = pct(exam.obtained, exam.total);
      exam.grade = gradeFor(exam.percentage);
      exam.papers.sort((a, b) => a.paperName.localeCompare(b.paperName));
    }
    term.exams.sort((a, b) => (a.examDate ?? "").localeCompare(b.examDate ?? ""));
    term.percentage = pct(term.obtained, term.total);
    term.grade = gradeFor(term.percentage);
  }

  // Named terms first in name order; the untermed bucket always trails.
  return list.sort((a, b) => {
    if (a.termId == null) return 1;
    if (b.termId == null) return -1;
    return a.termName.localeCompare(b.termName, undefined, { numeric: true });
  });
}

export function overallFromTerms(terms: TermScore[]) {
  const obtained = terms.reduce((sum, t) => sum + t.obtained, 0);
  const total = terms.reduce((sum, t) => sum + t.total, 0);
  const percentage = pct(obtained, total);
  return { obtained, total, percentage, grade: gradeFor(percentage) };
}

/** Mean grade point across papers -- the CGPA families expect on a CBSE-style card. */
export function cgpaFromTerms(terms: TermScore[]): number | null {
  const papers = terms.flatMap((t) => t.exams.flatMap((e) => e.papers));
  if (!papers.length) return null;
  const sum = papers.reduce((acc, p) => acc + gradePointFor(p.grade), 0);
  return Math.round((sum / papers.length) * 100) / 100;
}

export function boardResultTone(status: BoardResultStatus) {
  if (status === "PASS") return "success" as const;
  if (status === "FAIL") return "danger" as const;
  if (status === "COMPARTMENT") return "warning" as const;
  return "muted" as const;
}

export function gradeTone(grade: string) {
  if (grade === "A1" || grade === "A2") return "success" as const;
  if (grade === "B1" || grade === "B2") return "info" as const;
  if (grade === "C1" || grade === "C2" || grade === "D") return "warning" as const;
  return "danger" as const;
}
