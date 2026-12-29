import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { SectionCard } from "@/components/portal/portal-kit";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { formatINR } from "@/lib/format";
import type { Overview } from "@/lib/org-overview";

export function FeeChart({ months, inPlan }: { months: Overview["feeMonths"]; inPlan: boolean }) {
  const due = months.reduce((t, m) => t + m.due, 0);
  const collected = months.reduce((t, m) => t + m.collected, 0);
  if (!inPlan || !due) {
    return (
      <SectionCard title="Fee collection by month">
        <p className="px-5 pb-8 text-sm text-muted-foreground">
          {inPlan ? "No fees are due yet. The chart starts once a school assigns fees to its students." : "Fees are not in the plan."}
        </p>
      </SectionCard>
    );
  }
  const first = months[0]!;
  const rows = months.map((m) => ({ ...m, unpaid: Math.max(0, m.due - m.collected), short: m.name.slice(0, 3) }));
  return (
    <SectionCard
      title="Fee collection by month"
      note={`${Math.round((collected / due) * 100)}% of fees due since ${first.name} collected: ${formatINR(collected)} of ${formatINR(due)}`}
    >
      <div className="mt-auto px-3 pb-4 sm:px-5">
        <ChartContainer
          config={{ collected: { label: "Collected", color: "var(--chart-1)" }, unpaid: { label: "Not collected", color: "var(--chart-2)" } }}
          className="aspect-auto h-64 w-full"
          role="img"
          aria-label={rows.map((m) => `${m.name}: ${formatINR(m.collected)} of ${formatINR(m.due)} collected`).join(". ")}
        >
          <BarChart data={rows} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barCategoryGap="28%" maxBarSize={48}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="short" tickLine={false} axisLine={false} tickMargin={8} interval={0} tick={{ fill: "var(--muted-foreground)" }} />
            <YAxis tickLine={false} axisLine={false} width={52} tick={{ fill: "var(--muted-foreground)" }} tickFormatter={(v: number) => formatINR(v, true)} />
            <ChartTooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const m = payload?.[0]?.payload as (typeof rows)[number] | undefined;
                if (!active || !m) return null;
                return (
                  <div className="rounded-[8px] border bg-popover px-3 py-2 text-xs text-popover-foreground">
                    <p className="font-semibold">{m.name}: {Math.round((m.collected / m.due) * 100)}% collected</p>
                    <p className="mt-1 text-muted-foreground tabular-nums">{formatINR(m.collected)} collected</p>
                    <p className="text-muted-foreground tabular-nums">{formatINR(m.unpaid)} not collected</p>
                  </div>
                );
              }}
            />
            <Bar dataKey="collected" stackId="fees" fill="var(--color-collected)" isAnimationActive={false} />
            <Bar dataKey="unpaid" stackId="fees" fill="var(--color-unpaid)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
        <div aria-hidden className="mt-3 flex gap-5 px-2 text-[13px] sm:px-0 text-muted-foreground">
          <span className="flex items-center gap-2"><i className="size-2.5 rounded-[3px] bg-chart-1" />Collected</span>
          <span className="flex items-center gap-2"><i className="size-2.5 rounded-[3px] bg-chart-2" />Not collected</span>
        </div>
      </div>
    </SectionCard>
  );
}
