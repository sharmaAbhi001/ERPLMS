import printJsCjs from "print-js";

type PrintJsFn = (opts: {
  printable: string;
  type: "raw-html";
  documentTitle?: string;
  scanStyles?: boolean;
  showModal?: boolean;
  style?: string;
  onError?: (error: unknown) => void;
}) => void;

function resolvePrintJs(): PrintJsFn {
  const mod = printJsCjs as unknown as PrintJsFn | { default: PrintJsFn };
  return typeof mod === "function" ? mod : mod.default;
}

/** Human receipt line: "Lab · Jan 2027", "Tuition · Aug 2026", "Annual". */
export function formatFeePeriodLabel(periodKey: string): string | null {
  const ym = periodKey.match(/(\d{4}-\d{2})/);
  if (ym) {
    const [y, m] = ym[1].split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  const yq = periodKey.match(/(\d{4})-Q(\d)/);
  if (yq) return `Q${yq[2]} ${yq[1]}`;
  return null;
}

export function formatAllocationLabel(
  feeLineType: string,
  periodKey: string,
  lineLabel?: string | null,
): string {
  const name =
    feeLineType === "TUITION"
      ? "Tuition"
      : feeLineType === "ANNUAL"
        ? "Annual"
        : feeLineType === "EXAM"
          ? "Exam"
          : lineLabel?.trim() || "Other";
  const period = formatFeePeriodLabel(periodKey);
  return period ? `${name} · ${period}` : name;
}

export function allocationDisplayName(a: {
  label?: string | null;
  feeLineType?: string;
  periodKey?: string;
  feeDue?: {
    feeLineType: string;
    periodKey: string;
    classFeeLine?: { label?: string | null } | null;
  };
}): string {
  if (a.label) return a.label;
  const type = a.feeDue?.feeLineType ?? a.feeLineType ?? "";
  const period = a.feeDue?.periodKey ?? a.periodKey ?? "";
  return formatAllocationLabel(type, period, a.feeDue?.classFeeLine?.label);
}

export type ReceiptPrintFormat = "THERMAL_80" | "A4" | "A4_HALF";

export const RECEIPT_PRINT_OPTIONS: Array<{ value: ReceiptPrintFormat; label: string }> = [
  { value: "THERMAL_80", label: "Thermal 80mm" },
  { value: "A4", label: "A4" },
  { value: "A4_HALF", label: "A4 half" },
];

export type FeeReceiptPrintData = {
  receiptNumber: string;
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  schoolLogo?: string | null;
  gstin?: string | null;
  studentName: string;
  rollNumber: string;
  className: string;
  sectionName?: string | null;
  amount: number | string;
  appliedAmount?: number | string;
  unappliedAmount?: number | string;
  modeOfPayment: string;
  paidByName?: string | null;
  referenceNo?: string | null;
  paidAt: string | Date;
  notes?: string | null;
  outstandingAfter?: number | string;
  allocations: Array<{
    feeLineType: string;
    periodKey: string;
    amount: number | string;
    label?: string | null;
  }>;
  examOnly?: boolean;
  format?: ReceiptPrintFormat;
  copies?: number;
};

function money(n: number | string | null | undefined) {
  return Number(n ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ` ${ONES[o]}` : ""}`.trim();
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h && rest) return `${ONES[h]} Hundred ${twoDigitWords(rest)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigitWords(rest);
}

/** Indian numbering: crore / lakh / thousand. */
export function amountInWordsInr(value: number | string): string {
  const n = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(n) || n < 0) return "Zero Rupees Only";
  const rupees = Math.floor(n);
  const paise = Math.round((n - rupees) * 100);
  if (rupees === 0 && paise === 0) return "Zero Rupees Only";

  const crore = Math.floor(rupees / 1_00_00_000);
  const lakh = Math.floor((rupees % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((rupees % 1_00_000) / 1000);
  const hundred = rupees % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${threeDigitWords(crore)} Crore`);
  if (lakh) parts.push(`${threeDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${threeDigitWords(thousand)} Thousand`);
  if (hundred) parts.push(threeDigitWords(hundred));

  let out = rupees === 0 ? "Zero Rupees" : `${parts.join(" ")} Rupees`;
  if (paise) out += ` and ${twoDigitWords(paise)} Paise`;
  return `${out} Only`;
}

export function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pageCss(format: ReceiptPrintFormat) {
  if (format === "THERMAL_80") {
    return `
      @page { size: 80mm auto; margin: 3mm; }
      html, body { width: 74mm; margin: 0; padding: 0; }
      body { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 11px; color: #111; }
      .slip { width: 74mm; }
      .head { text-align: center; }
      .head img { max-height: 36px; max-width: 72px; object-fit: contain; }
      h1 { font-size: 13px; margin: 4px 0 2px; }
      .sub { font-size: 10px; color: #333; }
      .rule { border-top: 1px dashed #333; margin: 6px 0; }
      .row { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
      table { width: 100%; border-collapse: collapse; font-size: 10px; }
      td { padding: 2px 0; vertical-align: top; }
      td.amt { text-align: right; white-space: nowrap; }
      .total { font-weight: 700; font-size: 12px; }
      .foot { text-align: center; font-size: 9px; margin-top: 8px; color: #444; }
      .copy-tag { text-align: center; font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; }
    `;
  }
  if (format === "A4_HALF") {
    return `
      @page { size: 210mm 148mm; margin: 8mm; }
      body { font-family: "Segoe UI", system-ui, sans-serif; font-size: 12px; color: #111; margin: 0; }
      .slip { min-height: 128mm; }
      .letterhead { display: flex; gap: 12px; align-items: center; border-bottom: 2px solid #1e3a5f; padding-bottom: 8px; }
      .letterhead img { height: 48px; max-width: 72px; object-fit: contain; }
      h1 { font-size: 16px; margin: 0; color: #1e3a5f; }
      .sub { font-size: 11px; color: #444; }
      h2 { font-size: 13px; margin: 10px 0 8px; letter-spacing: 0.04em; text-transform: uppercase; }
      .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 20px; margin-bottom: 10px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; }
      th { background: #f3f6f9; font-size: 11px; }
      td.amt, th.amt { text-align: right; }
      .totals { margin-top: 8px; }
      .words { font-size: 11px; font-style: italic; margin-top: 6px; }
      .sign { display: flex; justify-content: space-between; margin-top: 18px; font-size: 11px; }
      .sign span { border-top: 1px solid #999; padding-top: 4px; min-width: 140px; text-align: center; }
      .copy-tag { font-size: 10px; color: #666; }
    `;
  }
  return `
    @page { size: A4; margin: 14mm; }
    body { font-family: "Segoe UI", system-ui, sans-serif; font-size: 13px; color: #111; margin: 0; }
    .slip { min-height: 250mm; }
    .letterhead { display: flex; gap: 16px; align-items: center; border-bottom: 3px solid #1e3a5f; padding-bottom: 12px; }
    .letterhead img { height: 64px; max-width: 96px; object-fit: contain; }
    h1 { font-size: 22px; margin: 0; color: #1e3a5f; }
    .sub { font-size: 12px; color: #444; margin-top: 2px; }
    h2 { font-size: 15px; margin: 16px 0 10px; letter-spacing: 0.06em; text-transform: uppercase; color: #1e3a5f; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 28px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #c5cdd6; padding: 7px 8px; text-align: left; }
    th { background: #eef3f8; }
    td.amt, th.amt { text-align: right; }
    .totals { margin-top: 12px; font-size: 14px; }
    .words { font-size: 12px; font-style: italic; margin-top: 8px; }
    .sign { display: flex; justify-content: space-between; margin-top: 48px; font-size: 12px; }
    .sign span { border-top: 1px solid #999; padding-top: 6px; min-width: 180px; text-align: center; }
    .copy-tag { font-size: 11px; color: #666; }
    .muted { color: #666; font-size: 11px; margin-top: 28px; }
  `;
}

function headerBlock(data: FeeReceiptPrintData, compact: boolean) {
  const logo = data.schoolLogo
    ? `<img src="${escapeHtml(data.schoolLogo)}" alt="" />`
    : "";
  const lines = [data.schoolAddress, data.schoolPhone, data.schoolEmail, data.gstin ? `GSTIN: ${data.gstin}` : ""]
    .filter((x) => x && String(x).trim())
    .map((x) => escapeHtml(String(x)));
  if (compact) {
    return `<div class="head">${logo}<h1>${escapeHtml(data.schoolName || "School")}</h1>
      <div class="sub">${lines.join("<br/>")}</div></div>`;
  }
  return `<div class="letterhead">${logo}<div>
      <h1>${escapeHtml(data.schoolName || "School")}</h1>
      <div class="sub">${lines.join(" · ")}</div>
    </div></div>`;
}

function classLabel(data: FeeReceiptPrintData) {
  const sec = data.sectionName?.trim();
  return sec ? `${data.className} / ${sec}` : data.className;
}

function renderThermal(data: FeeReceiptPrintData, paidAt: string, copyLabel: string) {
  const rows = data.allocations
    .map(
      (a) =>
        `<tr><td>${escapeHtml(allocationDisplayName(a))}</td><td class="amt">${money(a.amount)}</td></tr>`,
    )
    .join("");
  return `
    ${copyLabel ? `<div class="copy-tag">${escapeHtml(copyLabel)}</div>` : ""}
    ${headerBlock(data, true)}
    <div class="rule"></div>
    <div style="text-align:center;font-weight:700">FEE RECEIPT${data.examOnly ? " (EXAM)" : ""}</div>
    <div class="rule"></div>
    <div class="row"><span>Rcpt</span><span>${escapeHtml(data.receiptNumber)}</span></div>
    <div class="row"><span>Date</span><span>${escapeHtml(paidAt)}</span></div>
    <div class="row"><span>Student</span><span>${escapeHtml(data.studentName)}</span></div>
    <div class="row"><span>Class</span><span>${escapeHtml(classLabel(data))}</span></div>
    <div class="row"><span>Roll</span><span>${escapeHtml(data.rollNumber)}</span></div>
    <div class="row"><span>Mode</span><span>${escapeHtml(data.modeOfPayment)}</span></div>
    ${data.paidByName ? `<div class="row"><span>Paid by</span><span>${escapeHtml(data.paidByName)}</span></div>` : ""}
    ${data.referenceNo ? `<div class="row"><span>Ref</span><span>${escapeHtml(data.referenceNo)}</span></div>` : ""}
    <div class="rule"></div>
    <table>
      <tbody>${rows || `<tr><td colspan="2">No allocations</td></tr>`}</tbody>
    </table>
    <div class="rule"></div>
    <div class="row total"><span>Received</span><span>${money(data.amount)}</span></div>
    <div class="row"><span>Applied</span><span>${money(data.appliedAmount ?? data.amount)}</span></div>
    ${
      Number(data.unappliedAmount ?? 0) > 0
        ? `<div class="row"><span>Unapplied</span><span>${money(data.unappliedAmount)}</span></div>`
        : ""
    }
    ${
      data.outstandingAfter != null
        ? `<div class="row"><span>Balance</span><span>${money(data.outstandingAfter)}</span></div>`
        : ""
    }
    ${data.notes ? `<p>${escapeHtml(data.notes)}</p>` : ""}
    <div class="foot">Thank you<br/>Computer generated receipt</div>
  `;
}

function renderPage(data: FeeReceiptPrintData, paidAt: string, copyLabel: string, compact: boolean) {
  const rows = data.allocations
    .map(
      (a) =>
        `<tr><td>${escapeHtml(allocationDisplayName(a))}</td><td class="amt">${money(a.amount)}</td></tr>`,
    )
    .join("");
  return `
    ${headerBlock(data, false)}
    <h2>Fee payment receipt${data.examOnly ? " (Exam)" : ""} ${copyLabel ? `<span class="copy-tag">· ${escapeHtml(copyLabel)}</span>` : ""}</h2>
    <div class="meta">
      <div><strong>Receipt no.</strong> ${escapeHtml(data.receiptNumber)}</div>
      <div><strong>Date</strong> ${escapeHtml(paidAt)}</div>
      <div><strong>Student</strong> ${escapeHtml(data.studentName)}</div>
      <div><strong>Roll no.</strong> ${escapeHtml(data.rollNumber)}</div>
      <div><strong>Class</strong> ${escapeHtml(classLabel(data))}</div>
      <div><strong>Mode</strong> ${escapeHtml(data.modeOfPayment)}</div>
      <div><strong>Paid by</strong> ${escapeHtml(data.paidByName || "—")}</div>
      <div><strong>Reference / UPI</strong> ${escapeHtml(data.referenceNo || "—")}</div>
    </div>
    <table>
      <thead><tr><th>Particulars</th><th class="amt">Amount (INR)</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="2">No allocations</td></tr>`}</tbody>
    </table>
    <div class="totals">
      <div><strong>Amount received:</strong> ${money(data.amount)}</div>
      <div>Applied: ${money(data.appliedAmount ?? data.amount)}
        ${Number(data.unappliedAmount ?? 0) > 0 ? ` · Unapplied: ${money(data.unappliedAmount)}` : ""}
        ${data.outstandingAfter != null ? ` · Outstanding: ${money(data.outstandingAfter)}` : ""}
      </div>
    </div>
    <p class="words">In words: ${escapeHtml(amountInWordsInr(data.amount))}</p>
    ${data.notes ? `<p><strong>Notes:</strong> ${escapeHtml(data.notes)}</p>` : ""}
    <div class="sign"><span>Parent / Payer</span><span>Cashier / Accountant</span></div>
    ${compact ? "" : `<p class="muted">This is a computer-generated receipt. Allocations follow school fee waterfall (annual, then monthly other then tuition, oldest first).</p>`}
  `;
}

function buildReceiptMarkup(data: FeeReceiptPrintData) {
  const format: ReceiptPrintFormat = data.format ?? "THERMAL_80";
  const copies = Math.min(2, Math.max(1, data.copies ?? 1));
  const paidAt =
    data.paidAt instanceof Date
      ? data.paidAt.toLocaleString()
      : new Date(data.paidAt).toLocaleString();

  const copyLabels = copies === 2 ? ["Office copy", "Parent copy"] : [""];
  const bodyHtml = copyLabels
    .map((label, i) => {
      const inner =
        format === "THERMAL_80"
          ? renderThermal(data, paidAt, label)
          : renderPage(data, paidAt, label, format === "A4_HALF");
      const br = i < copies - 1 ? "page-break-after:always" : "";
      return `<section class="slip" style="${br}">${inner}</section>`;
    })
    .join("");

  const css = `${pageCss(format)}
    @media print {
      body { padding: 0; }
      .slip { page-break-inside: avoid; }
    }`;

  return {
    title: `Receipt ${data.receiptNumber}`,
    bodyHtml,
    css,
  };
}

/** Print a fee receipt via Print.js (hidden iframe + native print dialog). */
export function printFeeReceipt(data: FeeReceiptPrintData) {
  const doc = buildReceiptMarkup(data);
  const print = resolvePrintJs();
  print({
    printable: doc.bodyHtml,
    type: "raw-html",
    documentTitle: doc.title,
    scanStyles: false,
    showModal: false,
    style: doc.css,
    onError() {
      window.alert("Could not print the receipt. Try again.");
    },
  });
}

export type FeeReceiptApiData = {
  payment: {
    receiptNumber: string;
    amount: number | string;
    paidAt: string | Date;
    modeOfPayment: string;
    paidByName?: string | null;
    referenceNo?: string | null;
    notes?: string | null;
    examOnly?: boolean;
    unappliedAmount?: number | string;
  };
  allocations: Array<{
    feeLineType: string;
    periodKey: string;
    amount: number | string;
    label?: string | null;
  }>;
  appliedAmount?: number | string;
  unappliedAmount?: number | string;
  studentName: string;
  rollNumber: string;
  className: string;
  sectionName?: string | null;
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  schoolLogo?: string | null;
  gstin?: string | null;
  outstandingAfter?: number | string;
  receiptPrintFormat?: ReceiptPrintFormat;
  receiptCopies?: number;
};

export function printFeeReceiptFromApi(r: FeeReceiptApiData) {
  printFeeReceipt({
    receiptNumber: r.payment.receiptNumber,
    schoolName: r.schoolName,
    schoolAddress: r.schoolAddress,
    schoolPhone: r.schoolPhone,
    schoolEmail: r.schoolEmail,
    schoolLogo: r.schoolLogo,
    gstin: r.gstin,
    studentName: r.studentName,
    rollNumber: r.rollNumber,
    className: r.className,
    sectionName: r.sectionName,
    amount: r.payment.amount,
    appliedAmount: r.appliedAmount,
    unappliedAmount: r.unappliedAmount ?? r.payment.unappliedAmount,
    modeOfPayment: r.payment.modeOfPayment,
    paidByName: r.payment.paidByName,
    referenceNo: r.payment.referenceNo,
    paidAt: r.payment.paidAt,
    notes: r.payment.notes,
    outstandingAfter: r.outstandingAfter,
    allocations: r.allocations,
    examOnly: r.payment.examOnly,
    format: r.receiptPrintFormat,
    copies: r.receiptCopies,
  });
}
