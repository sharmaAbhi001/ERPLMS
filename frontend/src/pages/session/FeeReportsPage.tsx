import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis } from "recharts";
import {
  BadgePercent,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Download,
  Hourglass,
  IndianRupee,
  PieChart as PieIcon,
  Printer,
  Wallet,
} from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import {
  CodeChip,
  CountLabel,
  PageStack,
  PersonCell,
  SearchInput,
  SectionCard,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { StatCard } from "@/components/stat-card";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { toast } from "@/components/ui/toast";
import { useFeeReportsStore, type FeeReportsTab } from "@/stores/fee-reports-store";
import { printFeeReceiptFromApi } from "./feeReceiptPrint";
import type { SessionCtx } from "./session-ctx";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

type ClassOption = { classId: number; className: string };

type Summary = {
  totals: {
    due: number;
    paid: number;
    concession: number;
    outstanding: number;
    collected: number;
  };
  byClass: Array<{ classId: number; className: string; due: number; paid: number; outstanding: number }>;
  byPaymentMode: Array<{ mode: string; amount: number; count: number }>;
};

type Aging = {
  buckets: Array<{ key: string; label: string; count: number; amount: number }>;
};

type PaymentRow = {
  id: number;
  receiptNumber: string;
  amount: number;
  modeOfPayment: string;
  paidAt: string;
  collector: string | null;
  student: { id: number; name: string; admissionNumber?: string | null };
  className: string;
  rollNumber: string;
};

type PaymentsPage = {
  page: number;
  pageSize: number;
  total: number;
  items: PaymentRow[];
};

const modeChartConfig = {
  amount: { label: "Amount", color: "var(--chart-1)" },
} satisfies ChartConfig;

const agingChartConfig = {
  amount: { label: "Outstanding", color: "var(--chart-3)" },
} satisfies ChartConfig;

const MODE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

const AGING_I18N: Record<string, string> = {
  current: "reports.agingCurrent",
  d1_30: "reports.aging1to30",
  d31_60: "reports.aging31to60",
  d60plus: "reports.aging60plus",
};

function formatInr(n: number) {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function csvEscape(value: string | number | null | undefined) {
  const s = String(value ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function FeeReportsPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const tab = useFeeReportsStore((s) => s.tab);
  const setTab = useFeeReportsStore((s) => s.setTab);
  const classId = useFeeReportsStore((s) => s.classId);
  const setClassId = useFeeReportsStore((s) => s.setClassId);
  const from = useFeeReportsStore((s) => s.from);
  const setFrom = useFeeReportsStore((s) => s.setFrom);
  const to = useFeeReportsStore((s) => s.to);
  const setTo = useFeeReportsStore((s) => s.setTo);
  const q = useFeeReportsStore((s) => s.q);
  const setQ = useFeeReportsStore((s) => s.setQ);
  const page = useFeeReportsStore((s) => s.page);
  const setPage = useFeeReportsStore((s) => s.setPage);
  const pageSize = useFeeReportsStore((s) => s.pageSize);

  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [aging, setAging] = useState<Aging | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentsPage | null>(null);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [searchDraft, setSearchDraft] = useState(q);

  useEffect(() => {
    apiGet<ClassOption[]>(
      `/fees/class-structures?schoolId=${schoolId}&academicYearId=${academicYearId}`,
    )
      .then(setClasses)
      .catch(() => setClasses([]));
  }, [schoolId, academicYearId]);

  useEffect(() => {
    setOverviewLoading(true);
    const qs = `schoolId=${schoolId}&academicYearId=${academicYearId}`;
    Promise.all([
      apiGet<Summary>(`/fees/reports/summary?${qs}`),
      apiGet<Aging>(`/fees/reports/aging?${qs}`),
    ])
      .then(([s, a]) => {
        setSummary(s);
        setAging(a);
      })
      .catch(() => {
        setSummary(null);
        setAging(null);
      })
      .finally(() => setOverviewLoading(false));
  }, [schoolId, academicYearId]);

  useEffect(() => {
    const handle = window.setTimeout(() => setQ(searchDraft), 300);
    return () => window.clearTimeout(handle);
  }, [searchDraft, setQ]);

  useEffect(() => {
    setPaymentsLoading(true);
    const params = new URLSearchParams({
      schoolId: String(schoolId),
      academicYearId: String(academicYearId),
      page: String(page),
      pageSize: String(pageSize),
    });
    if (classId) params.set("classId", classId);
    if (q.trim()) params.set("q", q.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    apiGet<PaymentsPage>(`/fees/reports/payments?${params}`)
      .then(setPayments)
      .catch(() => setPayments(null))
      .finally(() => setPaymentsLoading(false));
  }, [schoolId, academicYearId, classId, q, from, to, page, pageSize]);

  const pages = Math.max(1, Math.ceil((payments?.total ?? 0) / pageSize));
  const agingRows = useMemo(
    () =>
      (aging?.buckets ?? []).map((b) => ({
        ...b,
        label: t(AGING_I18N[b.key] ?? b.label),
      })),
    [aging, t],
  );

  function exportCsv() {
    const items = payments?.items ?? [];
    const header = ["Receipt", "Student", "Class", "Amount", "Mode", "Paid at", "Collector"];
    const lines = [
      header.join(","),
      ...items.map((r) =>
        [
          r.receiptNumber,
          r.student.name,
          r.className,
          r.amount,
          r.modeOfPayment,
          new Date(r.paidAt).toISOString(),
          r.collector ?? "",
        ]
          .map(csvEscape)
          .join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fee-payments-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function reprint(id: number) {
    try {
      const receipt = await apiGet<Parameters<typeof printFeeReceiptFromApi>[0]>(
        `/fees/payments/${id}/receipt?schoolId=${schoolId}`,
      );
      printFeeReceiptFromApi(receipt);
    } catch (e) {
      toast.add({ title: e instanceof ApiError ? e.message : "Could not print the receipt.", type: "error" });
    }
  }

  const totals = summary?.totals;
  const collectionRate = totals && totals.due > 0 ? Math.round((totals.paid / totals.due) * 100) : 0;
  const modeTotal = (summary?.byPaymentMode ?? []).reduce((s, m) => s + m.amount, 0);
  const hasFilters = !!(classId || searchDraft || from || to);

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.reports}
        title={t("reports.title")}
        description={t("reports.description")}
        crumbs={[
          { label: t("nav.fees"), to: "../fees" },
          { label: t("nav.feeReports") },
        ]}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={CircleCheck}
          label={t("reports.collected")}
          value={formatINR(totals?.collected ?? 0, true)}
          hint={`${collectionRate}% of billed fees`}
          tone="success"
          loading={overviewLoading}
        />
        <StatCard
          icon={Clock}
          label={t("reports.outstanding")}
          value={formatINR(totals?.outstanding ?? 0, true)}
          hint="Still to be collected"
          tone="warning"
          loading={overviewLoading}
        />
        <StatCard
          icon={Wallet}
          label="Billed"
          value={formatINR(totals?.due ?? 0, true)}
          hint={`${formatINR(totals?.paid ?? 0, true)} paid against dues`}
          tone="info"
          loading={overviewLoading}
        />
        <StatCard
          icon={BadgePercent}
          label={t("reports.concession")}
          value={formatINR(totals?.concession ?? 0, true)}
          hint="Waivers and discounts"
          tone="neutral"
          loading={overviewLoading}
        />
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (value === "overview" || value === "payments") setTab(value as FeeReportsTab);
        }}
        className="gap-5"
      >
        <TabsList>
          <TabsTrigger value="overview">{t("reports.overview")}</TabsTrigger>
          <TabsTrigger value="payments">{t("reports.payments")}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title={t("reports.byMode")} description="How parents are paying" icon={PieIcon}>
              {overviewLoading ? (
                <div className="flex items-center gap-6">
                  <Skeleton className="size-44 rounded-full" />
                  <div className="flex-1 space-y-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-4 w-full" />
                    ))}
                  </div>
                </div>
              ) : (summary?.byPaymentMode.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">{t("empty.payments")}</p>
              ) : (
                <div className="flex flex-col items-center gap-6 sm:flex-row">
                  <ChartContainer config={modeChartConfig} className="aspect-square h-48 shrink-0">
                    <PieChart>
                      <ChartTooltip content={<ChartTooltipContent nameKey="mode" />} />
                      <Pie
                        data={summary?.byPaymentMode ?? []}
                        dataKey="amount"
                        nameKey="mode"
                        innerRadius={52}
                        strokeWidth={2}
                      >
                        {(summary?.byPaymentMode ?? []).map((_, i) => (
                          <Cell key={i} fill={MODE_COLORS[i % MODE_COLORS.length]} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <ul className="w-full space-y-2.5">
                    {(summary?.byPaymentMode ?? []).map((m, i) => (
                      <li key={m.mode} className="flex items-center gap-3 text-sm">
                        <span
                          className="size-2.5 shrink-0 rounded-sm"
                          style={{ background: MODE_COLORS[i % MODE_COLORS.length] }}
                        />
                        <span className="flex-1 capitalize">{m.mode.replace(/_/g, " ").toLowerCase()}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{m.count} receipts</span>
                        <span className="w-20 text-right font-medium tabular-nums">{formatINR(m.amount, true)}</span>
                        <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                          {modeTotal ? Math.round((m.amount / modeTotal) * 100) : 0}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </SectionCard>

            <SectionCard title={t("reports.aging")} description="How long fees have been pending" icon={Hourglass}>
              {overviewLoading ? (
                <Skeleton className="h-52 w-full" />
              ) : (
                <div className="space-y-4">
                  <ChartContainer config={agingChartConfig} className="aspect-auto h-44 w-full">
                    <BarChart data={agingRows} accessibilityLayer>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="amount" fill="var(--color-amount)" radius={6} maxBarSize={48} />
                    </BarChart>
                  </ChartContainer>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {agingRows.map((b) => (
                      <div key={b.key} className="rounded-lg bg-muted/50 px-3 py-2">
                        <p className="text-[11px] text-muted-foreground">{b.label}</p>
                        <p className="text-sm font-semibold tabular-nums">{formatINR(b.amount, true)}</p>
                        <p className="text-[11px] text-muted-foreground">{b.count} dues</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </SectionCard>
          </div>

          <TableCard title={t("reports.byClass")} description="Collection progress for each class">
            {overviewLoading ? (
              <TableSkeleton rows={5} cols={5} />
            ) : !(summary?.byClass ?? []).length ? (
              <TableEmpty icon={Wallet} title="No class data yet" description="Fees appear here once fee plans are assigned." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t("reports.class")}</TableHead>
                    <TableHead className="text-right">{t("reports.due")}</TableHead>
                    <TableHead className="text-right">{t("reports.paid")}</TableHead>
                    <TableHead className="text-right">{t("reports.outstanding")}</TableHead>
                    <TableHead className="w-56">Collected</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(summary?.byClass ?? []).map((row) => {
                    const pct = row.due > 0 ? Math.round((row.paid / row.due) * 100) : 0;
                    return (
                      <TableRow key={row.classId}>
                        <TableCell className="font-medium">{row.className}</TableCell>
                        <TableCell className="text-right tabular-nums">₹{formatInr(row.due)}</TableCell>
                        <TableCell className="text-right tabular-nums text-success-foreground">
                          ₹{formatInr(row.paid)}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {row.outstanding > 0 ? `₹${formatInr(row.outstanding)}` : "—"}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn(
                                  "h-full rounded-full",
                                  pct >= 80 ? "bg-success" : pct >= 50 ? "bg-warning" : "bg-destructive",
                                )}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{pct}%</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </TableCard>
        </TabsContent>

        <TabsContent value="payments">
          <TableCard
            toolbar={
              <>
                <SearchInput value={searchDraft} onChange={setSearchDraft} placeholder={t("reports.search")} />
                <NativeSelect
                  aria-label={t("reports.class")}
                  className="w-full sm:w-40"
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                >
                  <option value="">{t("reports.allClasses")}</option>
                  {classes.map((c) => (
                    <option key={c.classId} value={String(c.classId)}>
                      {c.className}
                    </option>
                  ))}
                </NativeSelect>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="date"
                    className="h-9 w-38"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    aria-label={t("reports.from")}
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <Input
                    type="date"
                    className="h-9 w-38"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    aria-label={t("reports.to")}
                  />
                </div>
                {hasFilters ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchDraft("");
                      setClassId("");
                      setFrom("");
                      setTo("");
                    }}
                  >
                    Clear
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ml-auto"
                  onClick={exportCsv}
                  disabled={!payments?.items.length}
                >
                  <Download data-icon="inline-start" />
                  {t("reports.exportCsv")}
                </Button>
              </>
            }
            footer={
              payments?.items.length ? (
                <>
                  <span>
                    {t("reports.page", { page, pages })} · <CountLabel count={payments.total} noun="receipt" />
                  </span>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                      <ChevronLeft data-icon="inline-start" />
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= pages}
                      onClick={() => setPage(page + 1)}
                    >
                      Next
                      <ChevronRight data-icon="inline-end" />
                    </Button>
                  </div>
                </>
              ) : undefined
            }
          >
            {paymentsLoading ? (
              <TableSkeleton rows={8} cols={7} avatar />
            ) : !payments?.items.length ? (
              <TableEmpty icon={IndianRupee} title={t("reports.emptyPayments")} description={t("reports.emptyHint")} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t("reports.student")}</TableHead>
                    <TableHead>{t("reports.receipt")}</TableHead>
                    <TableHead>{t("reports.class")}</TableHead>
                    <TableHead>{t("reports.mode")}</TableHead>
                    <TableHead>{t("reports.paidAt")}</TableHead>
                    <TableHead>{t("reports.collector")}</TableHead>
                    <TableHead className="text-right">{t("reports.amount")}</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.items.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <PersonCell name={row.student.name} sub={row.rollNumber ? `Roll ${row.rollNumber}` : undefined} />
                      </TableCell>
                      <TableCell>
                        <CodeChip>{row.receiptNumber}</CodeChip>
                      </TableCell>
                      <TableCell>{row.className}</TableCell>
                      <TableCell>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">
                          {row.modeOfPayment.replace(/_/g, " ").toLowerCase()}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{formatDate(row.paidAt)}</TableCell>
                      <TableCell className="text-muted-foreground">{row.collector ?? "—"}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">₹{formatInr(row.amount)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Reprint receipt"
                          title="Reprint receipt"
                          onClick={() => void reprint(row.id)}
                        >
                          <Printer />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCard>
        </TabsContent>
      </Tabs>
    </PageStack>
  );
}
