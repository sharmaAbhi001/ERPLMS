import { Check, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type PlanCardModel = {
  id: number;
  planCode: string;
  planName: string;
  planDescription?: string | null;
  planPrice: number | string;
  durationInDays: number;
  modules: Array<{ code: string; name: string }>;
};

export const PLAN_COPY: Record<string, { tagline: string; highlight?: boolean }> = {
  BASIC: { tagline: "Core SIS for a single campus" },
  STANDARD: { tagline: "Growing schools with exams & portals", highlight: true },
  PROFESSIONAL: { tagline: "LMS and analytics for advanced teams" },
  ENTERPRISE: { tagline: "Full school operating system" },
};

export function formatInr(amount: number | string) {
  const n = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(n) || n <= 0) return "Included";
  return `₹${n.toLocaleString("en-IN")}`;
}

export function PlanCards({
  plans,
  currentPlanCode,
  selectedPlanCode,
  onSelect,
  catalogModules,
}: {
  plans: PlanCardModel[];
  currentPlanCode?: string | null;
  selectedPlanCode?: string | null;
  onSelect?: (planCode: string) => void;
  catalogModules?: Array<{ code: string; name: string }>;
}) {
  const allModules =
    catalogModules ??
    Array.from(
      new Map(
        plans.flatMap((p) => p.modules.map((m) => [m.code, m] as const)),
      ).values(),
    ).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
      {plans.map((plan) => {
        const isCurrent = currentPlanCode === plan.planCode;
        const isSelected = selectedPlanCode === plan.planCode;
        const copy = PLAN_COPY[plan.planCode];
        const included = new Set(plan.modules.map((m) => m.code));
        const interactive = Boolean(onSelect);

        return (
          <Card
            key={plan.id}
            className={cn(
              "relative overflow-hidden transition",
              (isCurrent || isSelected) && "border-primary shadow-md ring-1 ring-primary/30",
              interactive && "cursor-pointer hover:border-primary/50",
            )}
            onClick={() => onSelect?.(plan.planCode)}
          >
            {(isCurrent || copy?.highlight) && (
              <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
            )}
            <CardHeader className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-lg">{plan.planName}</CardTitle>
                {isCurrent ? <Badge>Current plan</Badge> : null}
                {isSelected && !isCurrent ? <Badge variant="secondary">Selected</Badge> : null}
              </div>
              <CardDescription>
                {plan.planDescription || copy?.tagline || "ERPLMS subscription"}
              </CardDescription>
              <p className="text-2xl font-semibold tabular-nums">
                {formatInr(plan.planPrice)}
                {Number(plan.planPrice) > 0 ? (
                  <span className="text-sm font-normal text-muted-foreground">
                    {" "}
                    / {plan.durationInDays} days
                  </span>
                ) : null}
              </p>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Modules ({plan.modules.length})
              </p>
              <ul className="max-h-56 space-y-1.5 overflow-y-auto text-sm">
                {allModules.map((m) => {
                  const ok = included.has(m.code);
                  return (
                    <li
                      key={m.code}
                      className={cn(
                        "flex items-center gap-2",
                        ok ? "text-foreground" : "text-muted-foreground/70",
                      )}
                    >
                      {ok ? (
                        <Check className="size-3.5 shrink-0 text-primary" />
                      ) : (
                        <Lock className="size-3.5 shrink-0 opacity-50" />
                      )}
                      <span className={ok ? undefined : "line-through decoration-muted-foreground/40"}>
                        {m.name}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function toPlanCardModels(
  plans: Array<{
    id: number;
    planCode: string;
    planName: string;
    planDescription?: string | null;
    planPrice: number | string;
    durationInDays: number;
    planModules?: Array<{ module: { moduleCode: string; moduleName: string } }>;
  }>,
): PlanCardModel[] {
  return plans.map((p) => ({
    id: p.id,
    planCode: p.planCode,
    planName: p.planName,
    planDescription: p.planDescription,
    planPrice: p.planPrice,
    durationInDays: p.durationInDays,
    modules: (p.planModules ?? []).map((pm) => ({
      code: pm.module.moduleCode,
      name: pm.module.moduleName,
    })),
  }));
}
