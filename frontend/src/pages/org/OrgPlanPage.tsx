import { useEffect, useState } from "react";
import { apiGet, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PlanCards, formatInr, toPlanCardModels } from "@/components/plan-cards";
import { printBillingInvoice } from "@/lib/billing-invoice-print";

type Plan = {
  id: number;
  planCode: string;
  planName: string;
  planDescription?: string | null;
  planPrice: string | number;
  durationInDays: number;
  planModules?: Array<{ module: { moduleCode: string; moduleName: string } }>;
};

type OrgSub = {
  id: number;
  status: string;
  expiresAt: string;
  plan: Plan;
};

type Invoice = {
  id: number;
  invoiceNumber: string;
  amount: string | number;
  status: string;
  dueAt?: string | null;
  paidAt?: string | null;
  billingName?: string | null;
  plan: { planCode: string; planName: string };
  paymentLinks?: Array<{ url: string; status: string }>;
};

export function OrgPlanPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subs, setSubs] = useState<OrgSub[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      apiGet<Plan[]>("/plans"),
      apiGet<OrgSub[]>("/entitlements/org"),
      apiGet<Invoice[]>("/billing/org/mine"),
    ])
      .then(([p, s, inv]) => {
        setPlans(p);
        setSubs(s);
        setInvoices(inv);
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Failed to load plan");
      });
  }, []);

  const current = subs.find((s) => s.status === "ACTIVE") ?? subs[0] ?? null;
  const cards = toPlanCardModels(plans);
  const catalog = Array.from(
    new Map(
      cards.flatMap((p) => p.modules.map((m) => [m.code, m] as const)),
    ).values(),
  );

  return (
    <div className="grid gap-6">
      <PageHeader
        icon={PAGE_ICONS.org}
        title="Plan & billing"
        description="See your current subscription, compare plans, and review invoices."
      />

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary/5 via-background to-background">
        <CardHeader>
          <CardTitle className="text-xl">
            {current ? (
              <>
                You are on <span className="text-primary">{current.plan.planName}</span>
              </>
            ) : (
              "No active paid plan yet"
            )}
          </CardTitle>
          <CardDescription>
            {current
              ? `Expires ${new Date(current.expiresAt).toLocaleDateString()} · ${(current.plan.planModules ?? []).length || "—"} modules included`
              : "Your organization can sign in. Paid modules unlock after invoice payment or a complimentary grant from platform admin."}
          </CardDescription>
        </CardHeader>
        {current ? (
          <CardContent className="flex flex-wrap gap-2">
            <Badge>{current.plan.planCode}</Badge>
            <Badge variant="outline">{formatInr(current.plan.planPrice)} / year list</Badge>
          </CardContent>
        ) : null}
      </Card>

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Compare plans
        </h2>
        <PlanCards plans={cards} currentPlanCode={current?.plan.planCode} catalogModules={catalog} />
        <p className="mt-3 text-xs text-muted-foreground">
          Plan changes are issued by the platform team (invoice + payment link). Self-serve checkout
          with Razorpay will plug in later.
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Invoices
        </h2>
        <div className="space-y-2">
          {invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invoices yet.</p>
          ) : (
            invoices.map((inv) => (
              <Card key={inv.id} size="sm">
                <CardHeader className="border-b">
                  <CardTitle className="text-base">
                    {inv.invoiceNumber} · {inv.plan.planName}
                  </CardTitle>
                  <CardDescription>
                    {formatInr(inv.amount)} · {inv.status}
                    {inv.dueAt ? ` · due ${new Date(inv.dueAt).toLocaleDateString()}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2 pt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      printBillingInvoice({
                        invoiceNumber: inv.invoiceNumber,
                        amount: Number(inv.amount),
                        status: inv.status,
                        planName: inv.plan.planName,
                        billingName: inv.billingName,
                        paidAt: inv.paidAt,
                        dueAt: inv.dueAt,
                      })
                    }
                  >
                    Print invoice
                  </Button>
                  {inv.status === "ISSUED" && inv.paymentLinks?.[0]?.url ? (
                    <a href={inv.paymentLinks[0].url} target="_blank" rel="noreferrer">
                      <Button size="sm">Pay now</Button>
                    </a>
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
