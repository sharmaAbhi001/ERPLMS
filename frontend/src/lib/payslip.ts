import printJsCjs from "print-js";
import { amountInWordsInr, escapeHtml } from "@/pages/session/feeReceiptPrint";

/** A payslip as the API returns it (`/ops/payroll/items/:id/payslip`, `/me/payslips`). */
export type Payslip = {
  id: number;
  employeeId: number;
  daysInMonth: number;
  lopDays: number;
  paidDays: number;
  basic: number;
  hra: number;
  da: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowance: number;
  bonus: number;
  pfEmployee: number;
  pfEmployer: number;
  otherDeductions: number;
  gross: number;
  deductions: number;
  net: number;
  remarks: string | null;
  employee: {
    id: number;
    firstName: string;
    lastName: string;
    employeeCode: string | null;
    employeeType: string;
    designation: string;
    department: string | null;
    uan: string | null;
    pan: string | null;
    bankName: string | null;
    bankAccountNo: string | null;
    ifsc: string | null;
    pfApplicable: boolean;
    joinDate: string | null;
  };
  run?: { id: number; periodKey: string; status: string; finalizedAt: string | null; paidAt: string | null };
  school?: { id: number; name: string };
};

export const EARNINGS: Array<{ key: keyof Payslip; label: string }> = [
  { key: "basic", label: "Basic pay" },
  { key: "da", label: "Dearness allowance" },
  { key: "hra", label: "House rent allowance" },
  { key: "conveyance", label: "Conveyance" },
  { key: "specialAllowance", label: "Special allowance" },
  { key: "otherAllowance", label: "Other allowance" },
  { key: "bonus", label: "Bonus / arrears" },
];

export const DEDUCTIONS: Array<{ key: keyof Payslip; label: string }> = [
  { key: "pfEmployee", label: "Provident fund (employee)" },
  { key: "otherDeductions", label: "Other deductions" },
];

/** "2026-04" -> "April 2026" */
export function monthLabel(periodKey: string) {
  const [y, m] = periodKey.split("-").map(Number);
  if (!y || !m) return periodKey;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

const rupees = (n: number) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function last4(acc?: string | null) {
  if (!acc) return "—";
  return acc.length > 4 ? `XXXX${acc.slice(-4)}` : acc;
}

type PrintJsFn = (opts: Record<string, unknown>) => void;
function printJs(): PrintJsFn {
  const mod = printJsCjs as unknown as PrintJsFn | { default: PrintJsFn };
  return typeof mod === "function" ? mod : mod.default;
}

export function printPayslip(p: Payslip) {
  const e = p.employee;
  const month = p.run ? monthLabel(p.run.periodKey) : "";
  const earn = EARNINGS.filter((r) => Number(p[r.key]) > 0 || r.key === "basic");
  const ded = DEDUCTIONS.filter((r) => Number(p[r.key]) > 0 || r.key === "pfEmployee");
  const rows = Math.max(earn.length, ded.length);
  const body = Array.from({ length: rows })
    .map((_, i) => {
      const a = earn[i];
      const b = ded[i];
      return `<tr>
        <td>${a ? escapeHtml(a.label) : ""}</td><td class="r">${a ? rupees(Number(p[a.key])) : ""}</td>
        <td>${b ? escapeHtml(b.label) : ""}</td><td class="r">${b ? rupees(Number(p[b.key])) : ""}</td>
      </tr>`;
    })
    .join("");
  const info = (k: string, v: string | null | undefined) =>
    `<div><span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(v || "—")}</span></div>`;

  const html = `
  <div class="slip">
    <header>
      <div>
        <h1>${escapeHtml(p.school?.name ?? "School")}</h1>
        <p>Payslip for ${escapeHtml(month)}</p>
      </div>
      <div class="status">${escapeHtml(p.run?.status === "PAID" ? "Paid" : "Finalised")}</div>
    </header>
    <section class="grid">
      ${info("Employee", `${e.firstName} ${e.lastName}`)}
      ${info("Employee code", e.employeeCode)}
      ${info("Designation", e.designation)}
      ${info("Department", e.department)}
      ${info("PAN", e.pan)}
      ${info("UAN (PF)", e.uan)}
      ${info("Bank", e.bankName ? `${e.bankName} · ${last4(e.bankAccountNo)}` : null)}
      ${info("Paid days", `${p.paidDays} of ${p.daysInMonth}${p.lopDays ? ` (LOP ${p.lopDays})` : ""}`)}
    </section>
    <table>
      <thead><tr><th>Earnings</th><th class="r">Amount</th><th>Deductions</th><th class="r">Amount</th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr><td>Gross earnings</td><td class="r">${rupees(p.gross)}</td><td>Total deductions</td><td class="r">${rupees(p.deductions)}</td></tr></tfoot>
    </table>
    <div class="net">
      <div><span>Net pay</span><strong>${rupees(p.net)}</strong></div>
      <p>${escapeHtml(amountInWordsInr(p.net))}</p>
    </div>
    ${p.pfEmployer ? `<p class="note">Employer PF contribution: ${rupees(p.pfEmployer)} (paid by the school, not deducted from salary).</p>` : ""}
    ${p.remarks ? `<p class="note">Remarks: ${escapeHtml(p.remarks)}</p>` : ""}
    <p class="foot">This is a computer-generated payslip and does not need a signature.</p>
  </div>`;

  const css = `
    *{box-sizing:border-box} body{font-family:Inter,Segoe UI,Arial,sans-serif;color:#1a1a1a;margin:0}
    .slip{max-width:760px;margin:24px auto;padding:28px;border:1px solid #e3e3e3;border-radius:12px}
    header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1a1a1a;padding-bottom:14px;margin-bottom:16px}
    h1{font-size:20px;margin:0;color:#1a1a1a} header p{margin:4px 0 0;color:#565656;font-size:13px}
    .status{font-size:12px;font-weight:600;color:#1a1a1a;background:#e6e6e6;border-radius:999px;padding:4px 12px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;margin-bottom:18px;font-size:13px}
    .grid div{display:flex;justify-content:space-between;border-bottom:1px dashed #e3e3e3;padding:4px 0}
    .k{color:#565656} .v{font-weight:600}
    table{width:100%;border-collapse:collapse;font-size:13px}
    th{background:#f6f6f6;text-align:left;padding:8px;font-weight:600}
    td{padding:7px 8px;border-bottom:1px solid #ececec} .r{text-align:right;font-variant-numeric:tabular-nums}
    tfoot td{font-weight:700;border-top:2px solid #cfcfcf;background:#f6f6f6}
    .net{margin-top:16px;padding:14px 16px;border-radius:10px;background:#1a1a1a;color:#fff}
    .net div{display:flex;justify-content:space-between;align-items:center;font-size:15px}
    .net strong{font-size:22px} .net p{margin:6px 0 0;font-size:12px;opacity:.85}
    .note{font-size:12px;color:#565656;margin:10px 0 0} .foot{font-size:11px;color:#707070;margin-top:18px;text-align:center}
  `;
  printJs()({
    printable: html,
    type: "raw-html",
    documentTitle: `Payslip ${month} - ${e.firstName} ${e.lastName}`,
    scanStyles: false,
    showModal: false,
    style: css,
    onError() {
      window.alert("Could not print the payslip. Try again.");
    },
  });
}
