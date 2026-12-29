import { apiGet } from "@/lib/api";
import { escapeHtml } from "./feeReceiptPrint";
import {
  BOARD_LEVEL_LABEL,
  cgpaFromTerms,
  divisionFor,
  groupResultsByTerm,
  num,
  overallFromTerms,
  type BoardResult,
  type ExamResultRow,
} from "@/lib/results";

type ReportCard = {
  enrollment: {
    rollNumber: string;
    student: { firstName: string; lastName: string; admissionNumber?: string | null };
    class: { className: string };
    section?: { sectionName: string } | null;
    school: { schoolName: string };
    academicYear: { academicYear: string };
  };
  results: ExamResultRow[];
  boardResults?: BoardResult[];
  attendancePct: number | null;
};

const STYLES = `
  * { box-sizing: border-box; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #111; margin: 0; padding: 28px 32px; }
  h1 { margin: 0; font-size: 20px; letter-spacing: .02em; }
  h2 { margin: 22px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: .08em; color: #444; }
  .sub { margin: 2px 0 0; font-size: 12px; color: #555; }
  .rule { border: 0; border-top: 2px solid #111; margin: 12px 0 16px; }
  .meta { display: flex; flex-wrap: wrap; gap: 6px 28px; font-size: 12px; margin-bottom: 4px; }
  .meta b { font-weight: 700; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 12px; }
  th, td { border: 1px solid #bbb; padding: 5px 7px; text-align: left; }
  th { background: #f2f2f2; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
  td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
  tfoot td { font-weight: 700; background: #fafafa; }
  .term { break-inside: avoid; }
  .sign { margin-top: 44px; display: flex; justify-content: space-between; font-size: 12px; }
  @media print { body { padding: 0; } }
`;

function marksRow(label: string, sub: string, obtained: number, total: number, grade: string) {
  return `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(sub)}</td><td class="n">${obtained}</td><td class="n">${total}</td><td class="n">${escapeHtml(grade)}</td></tr>`;
}

/**
 * Open a printable report card for one enrollment.
 *
 * Printed from the same rolled-up term view the portal shows, so a parent holding the
 * paper and a parent looking at the app are reading the same numbers -- including the
 * board marksheets, which belong on the card even though the school did not grade them.
 */
export async function printReportCard(enrollmentId: number, academicYearId: number) {
  const card = await apiGet<ReportCard>(
    `/exams/report-card?enrollmentId=${enrollmentId}&academicYearId=${academicYearId}`,
  );

  const terms = groupResultsByTerm(card.results ?? []);
  const overall = overallFromTerms(terms);
  const cgpa = cgpaFromTerms(terms);
  const { student, class: klass, section, school, academicYear } = card.enrollment;
  const fullName = `${student.firstName} ${student.lastName}`.trim();

  const termTables = terms
    .map((term) => {
      const rows = term.exams
        .flatMap((exam) =>
          exam.papers.map((paper) =>
            marksRow(exam.examName, paper.paperName, paper.obtained, paper.total, paper.grade),
          ),
        )
        .join("");
      return `<div class="term"><h2>${escapeHtml(term.termName)}</h2>
<table>
<thead><tr><th>Exam</th><th>Paper</th><th class="n">Marks</th><th class="n">Out of</th><th class="n">Grade</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td colspan="2">Term total</td><td class="n">${term.obtained}</td><td class="n">${term.total}</td><td class="n">${escapeHtml(term.grade)} · ${term.percentage}%</td></tr></tfoot>
</table></div>`;
    })
    .join("");

  const boardTables = (card.boardResults ?? [])
    .map((board) => {
      const subjects = Array.isArray(board.subjects) ? board.subjects : [];
      const percentage = num(board.percentage);
      const rows = subjects
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.subjectName)}</td><td>${escapeHtml(s.subjectCode)}</td><td class="n">${s.obtainedMarks}</td><td class="n">${s.maxMarks}</td><td class="n">${escapeHtml(s.grade ?? "")}</td></tr>`,
        )
        .join("");
      return `<div class="term"><h2>${escapeHtml(BOARD_LEVEL_LABEL[board.boardLevel])} · ${escapeHtml(board.boardName)} ${board.examYear}</h2>
<div class="meta"><span><b>Roll no.</b> ${escapeHtml(board.rollNumber)}</span>${
        board.registrationNumber
          ? `<span><b>Registration</b> ${escapeHtml(board.registrationNumber)}</span>`
          : ""
      }${board.stream ? `<span><b>Stream</b> ${escapeHtml(board.stream)}</span>` : ""}</div>
<table>
<thead><tr><th>Subject</th><th>Code</th><th class="n">Marks</th><th class="n">Out of</th><th class="n">Grade</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td colspan="2">Total</td><td class="n">${num(board.obtainedMarks)}</td><td class="n">${num(board.totalMarks)}</td><td class="n">${percentage}% · ${escapeHtml(board.division ?? divisionFor(percentage))}</td></tr></tfoot>
</table></div>`;
    })
    .join("");

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Report card · ${escapeHtml(fullName)}</title><style>${STYLES}</style></head><body>
<h1>${escapeHtml(school.schoolName)}</h1>
<p class="sub">Report card · ${escapeHtml(academicYear.academicYear)}</p>
<hr class="rule" />
<div class="meta">
  <span><b>Student</b> ${escapeHtml(fullName)}</span>
  <span><b>Class</b> ${escapeHtml(klass.className)}${section ? `-${escapeHtml(section.sectionName)}` : ""}</span>
  <span><b>Roll no.</b> ${escapeHtml(card.enrollment.rollNumber)}</span>
  ${student.admissionNumber ? `<span><b>Admission</b> ${escapeHtml(student.admissionNumber)}</span>` : ""}
</div>
<div class="meta">
  <span><b>Attendance</b> ${card.attendancePct ?? "—"}%</span>
  <span><b>Overall</b> ${overall.obtained} / ${overall.total} · ${overall.percentage}% · ${escapeHtml(overall.grade)}</span>
  ${cgpa == null ? "" : `<span><b>CGPA</b> ${cgpa.toFixed(2)}</span>`}
</div>
${termTables || "<h2>Term results</h2><p class=\"sub\">No results published for this session.</p>"}
${boardTables}
<div class="sign"><span>Class teacher ________________</span><span>Principal ________________</span></div>
</body></html>`;

  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}
