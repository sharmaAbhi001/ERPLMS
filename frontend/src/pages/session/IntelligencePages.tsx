import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis } from "recharts";
import { ChartBar, Clock, IndianRupee, Send, Sparkles, TrendingUp, Users } from "lucide-react";
import { PageStack, SectionCard } from "@/components/data-kit";
import { Spinner } from "@/components/ui/spinner";
import { formatINR } from "@/lib/format";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatCard } from "@/components/stat-card";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { toast } from "@/components/ui/toast";
import { useAnalyticsStore } from "@/stores/analytics-store";
import type { SessionCtx } from "./session-ctx";

type AnalyticsPayload = {
  attendanceByClass: Array<{
    classId: number;
    className: string;
    students: number;
    attendancePct: number | null;
  }>;
  feesByClass: Array<{
    classId: number;
    className: string;
    due: number;
    paid: number;
    outstanding: number;
  }>;
  collectionByMonth: Array<{ periodKey: string; label: string; collected: number }>;
};

const attendanceChartConfig = {
  attendancePct: { label: "Attendance %", color: "var(--chart-1)" },
} satisfies ChartConfig;

const feesChartConfig = {
  due: { label: "Due", color: "var(--chart-2)" },
  paid: { label: "Paid", color: "var(--chart-1)" },
} satisfies ChartConfig;

const collectionChartConfig = {
  collected: { label: "Collected", color: "var(--chart-3)" },
} satisfies ChartConfig;

export function AnalyticsPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const classId = useAnalyticsStore((s) => s.classId);
  const setClassId = useAnalyticsStore((s) => s.setClassId);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiGet<AnalyticsPayload>(
      `/dashboard/analytics?schoolId=${schoolId}&academicYearId=${academicYearId}`,
    )
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [schoolId, academicYearId]);

  const attendanceRows = useMemo(() => {
    const rows = data?.attendanceByClass ?? [];
    return classId ? rows.filter((r) => String(r.classId) === classId) : rows;
  }, [data, classId]);

  const feeRows = useMemo(() => {
    const rows = data?.feesByClass ?? [];
    return classId ? rows.filter((r) => String(r.classId) === classId) : rows;
  }, [data, classId]);

  const kpis = useMemo(() => {
    const students = attendanceRows.reduce((s, r) => s + r.students, 0);
    const attWeighted = attendanceRows.reduce(
      (s, r) => s + (r.attendancePct ?? 0) * r.students,
      0,
    );
    const attDenom = attendanceRows.filter((r) => r.attendancePct != null).reduce((s, r) => s + r.students, 0);
    const collected = feeRows.reduce((s, r) => s + r.paid, 0);
    const outstanding = feeRows.reduce((s, r) => s + r.outstanding, 0);
    return {
      students,
      attendancePct: attDenom ? Math.round(attWeighted / attDenom) : null,
      collected,
      outstanding,
    };
  }, [attendanceRows, feeRows]);

  const empty = !loading && !(data?.attendanceByClass.length || data?.feesByClass.length || data?.collectionByMonth.length);

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.analytics}
        title={t("analytics.title")}
        description={t("analytics.description")}
        crumbs={[
          { label: t("nav.groups.insights") },
          { label: t("nav.analytics") },
        ]}
        actions={
          <NativeSelect
            className="w-44"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            aria-label={t("analytics.allClasses")}
          >
            <option value="">{t("analytics.allClasses")}</option>
            {(data?.attendanceByClass ?? []).map((c) => (
              <option key={c.classId} value={String(c.classId)}>
                {c.className}
              </option>
            ))}
          </NativeSelect>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Users} label={t("analytics.students")} value={kpis.students.toLocaleString("en-IN")} tone="primary" loading={loading} />
        <StatCard
          icon={ChartBar}
          label={t("analytics.attendance")}
          value={kpis.attendancePct == null ? "—" : `${kpis.attendancePct}%`}
          hint="Average across classes"
          tone="info"
          loading={loading}
        />
        <StatCard
          icon={IndianRupee}
          label={t("analytics.collected")}
          value={formatINR(kpis.collected, true)}
          tone="success"
          loading={loading}
        />
        <StatCard
          icon={Clock}
          label={t("analytics.outstanding")}
          value={formatINR(kpis.outstanding, true)}
          tone="warning"
          loading={loading}
        />
      </div>

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-80 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl lg:col-span-2" />
        </div>
      ) : empty ? (
        <PageEmpty
          icon={PAGE_ICONS.analytics}
          title={t("analytics.empty")}
          description={t("analytics.emptyHint")}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <SectionCard title={t("analytics.attendanceByClass")} description="Percentage of days present" icon={ChartBar}>
              <ChartContainer config={attendanceChartConfig} className="aspect-auto h-64 w-full">
                <BarChart data={attendanceRows} accessibilityLayer>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="className" tickLine={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="attendancePct" fill="var(--color-attendancePct)" radius={6} maxBarSize={40} />
                </BarChart>
              </ChartContainer>
          </SectionCard>
          <SectionCard title={t("analytics.feesByClass")} description="Billed against collected" icon={IndianRupee}>
              <ChartContainer config={feesChartConfig} className="aspect-auto h-64 w-full">
                <BarChart data={feeRows} accessibilityLayer>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="className" tickLine={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar dataKey="due" fill="var(--color-due)" radius={6} maxBarSize={28} />
                  <Bar dataKey="paid" fill="var(--color-paid)" radius={6} maxBarSize={28} />
                </BarChart>
              </ChartContainer>
          </SectionCard>
          <SectionCard
            title={t("analytics.collectionByMonth")}
            description="Fee receipts month by month"
            icon={TrendingUp}
            className="lg:col-span-2"
          >
              {(data?.collectionByMonth.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">{t("empty.payments")}</p>
              ) : (
                <ChartContainer config={collectionChartConfig} className="aspect-auto h-64 w-full">
                  <LineChart data={data?.collectionByMonth ?? []} accessibilityLayer>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Line
                      type="monotone"
                      dataKey="collected"
                      stroke="var(--color-collected)"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ChartContainer>
              )}
          </SectionCard>
        </div>
      )}
    </PageStack>
  );
}

const AI_SUGGESTIONS = [
  "Which classes need attendance follow-up?",
  "Which classes have the most unpaid fees?",
  "How did fee collection change this month?",
  "Summarise this week's attendance for the staff meeting.",
];

export function AiPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const [q, setQ] = useState("Which classes need attendance follow-up?");
  const [answer, setAnswer] = useState("");
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask() {
    if (!q.trim()) return;
    setBusy(true);
    setAsked(q);
    try {
      const r = await apiPost<{ answer: string }>("/ai/ask", { schoolId, academicYearId, agent: "principal", question: q });
      setAnswer(r.answer);
    } catch (e) {
      setAnswer("");
      toast.add({ title: e instanceof ApiError ? e.message : "AI unavailable", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.ai}
        title="School AI"
        description="An assistant for the principal. It only reads this school's data. Each question uses AI credits."
      />

      <SectionCard title="Ask a question" description="Plain English works best." icon={Sparkles}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <Textarea
            value={q}
            onChange={(e) => setQ(e.target.value)}
            rows={3}
            placeholder="e.g. Which students have been absent three days in a row?"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void ask();
              }
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {AI_SUGGESTIONS.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => setQ(sug)}
                  className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {sug}
                </button>
              ))}
            </div>
            <Button type="submit" disabled={busy || !q.trim()}>
              {busy ? <Spinner data-icon="inline-start" /> : <Send data-icon="inline-start" />}
              {busy ? "Thinking…" : "Ask"}
            </Button>
          </div>
        </form>
      </SectionCard>

      {busy ? (
        <Card className="gap-3 p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-11/12" />
          <Skeleton className="h-3.5 w-4/5" />
        </Card>
      ) : answer ? (
        <Card className="gap-0 py-0">
          <div className="flex items-center gap-3 border-b border-border px-5 py-3">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Sparkles className="size-4" />
            </span>
            <p className="min-w-0 truncate text-sm font-medium">{asked}</p>
          </div>
          <div className="px-5 py-4 text-sm leading-relaxed whitespace-pre-wrap">{answer}</div>
        </Card>
      ) : null}
    </PageStack>
  );
}
