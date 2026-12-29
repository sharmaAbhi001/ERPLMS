/**
 * Monthly salary maths. Pure functions, so they are easy to check by hand.
 *
 *   paidDays   = daysInMonth - lopDays
 *   component  = monthly amount x paidDays / daysInMonth      (rounded to paise)
 *   gross      = basic + hra + da + conveyance + special + other + bonus
 *   PF wage    = basic + da (pro-rated), capped at the ceiling when pfCapAtCeiling
 *   PF         = round(PF wage x rate%)                       (to the rupee)
 *   deductions = employee PF + other deductions
 *   net        = gross - deductions
 *
 * Employer PF is a cost to the school: shown on the payslip, not deducted.
 */

export type Structure = {
  basicPay: number;
  hra: number;
  da: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowance: number;
  pfApplicable: boolean;
};

export type PfSettings = {
  pfEnabled: boolean;
  pfEmployeeRate: number;
  pfEmployerRate: number;
  pfWageCeiling: number;
  pfCapAtCeiling: boolean;
};

export type Adjustments = { lopDays: number; bonus: number; otherDeductions: number };

export const DEFAULT_PF: PfSettings = {
  pfEnabled: true,
  pfEmployeeRate: 12,
  pfEmployerRate: 12,
  pfWageCeiling: 15000,
  pfCapAtCeiling: true,
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function daysInMonth(periodKey: string) {
  const [y, m] = periodKey.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthBounds(periodKey: string) {
  const [y, m] = periodKey.split("-").map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)) };
}

/** Calendar days of [from, to] that fall inside the month (both ends inclusive). */
export function overlapDays(from: Date, to: Date, periodKey: string) {
  const { start, end } = monthBounds(periodKey);
  const day = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const a = Math.max(day(from), start.getTime());
  const b = Math.min(day(to), day(end));
  return b < a ? 0 : Math.round((b - a) / 86_400_000) + 1;
}

export function computeSlip(s: Structure, pf: PfSettings, adj: Adjustments, dim: number) {
  const lopDays = Math.min(Math.max(adj.lopDays, 0), dim);
  const paidDays = dim - lopDays;
  const f = dim > 0 ? paidDays / dim : 0;
  const basic = r2(s.basicPay * f);
  const hra = r2(s.hra * f);
  const da = r2(s.da * f);
  const conveyance = r2(s.conveyance * f);
  const specialAllowance = r2(s.specialAllowance * f);
  const otherAllowance = r2(s.otherAllowance * f);
  const bonus = r2(Math.max(adj.bonus, 0));
  const gross = r2(basic + hra + da + conveyance + specialAllowance + otherAllowance + bonus);

  let pfEmployee = 0;
  let pfEmployer = 0;
  if (pf.pfEnabled && s.pfApplicable) {
    const wage = basic + da;
    const pfWage = pf.pfCapAtCeiling ? Math.min(wage, pf.pfWageCeiling) : wage;
    pfEmployee = Math.round((pfWage * pf.pfEmployeeRate) / 100);
    pfEmployer = Math.round((pfWage * pf.pfEmployerRate) / 100);
  }
  const otherDeductions = r2(Math.max(adj.otherDeductions, 0));
  const deductions = r2(pfEmployee + otherDeductions);
  const net = r2(gross - deductions);
  return {
    daysInMonth: dim,
    lopDays,
    paidDays,
    basic,
    hra,
    da,
    conveyance,
    specialAllowance,
    otherAllowance,
    bonus,
    gross,
    pfEmployee,
    pfEmployer,
    otherDeductions,
    deductions,
    net,
  };
}

export function monthlyGross(s: Omit<Structure, "pfApplicable">) {
  return r2(s.basicPay + s.hra + s.da + s.conveyance + s.specialAllowance + s.otherAllowance);
}
