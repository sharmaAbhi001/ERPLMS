import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge, genericStatusTone } from "@/components/status-badge";
import { formatInr } from "@/components/plan-cards";
import { CreditCard } from "lucide-react";

type PublicLink = {
  token: string;
  status: string;
  invoice: {
    invoiceNumber: string;
    amount: string | number;
    currency: string;
    status: string;
    dueAt?: string | null;
    paidAt?: string | null;
    billingName?: string | null;
    plan: { planName: string; planCode: string };
    organization: { name: string; slug: string };
  };
};

export function MockPayPage() {
  const { token } = useParams();
  const [data, setData] = useState<PublicLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    apiGet<PublicLink>(`/billing/public/${token}`)
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Link not found"));
  }, [token]);

  async function pay() {
    if (!token) return;
    setPaying(true);
    setError(null);
    try {
      await apiPost(`/billing/public/mock-pay/${token}`, {});
      setDone(true);
      const refreshed = await apiGet<PublicLink>(`/billing/public/${token}`);
      setData(refreshed);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Payment failed");
    } finally {
      setPaying(false);
    }
  }

  const paid =
    done ||
    data?.invoice.status === "PAID" ||
    data?.invoice.status === "COMPLIMENTARY" ||
    data?.status === "PAID";

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <Card className="w-full max-w-md shadow-sm">
        <CardHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CreditCard className="size-5" />
          </div>
          <CardTitle>ERPLMS subscription payment</CardTitle>
          <CardDescription>
            Demo checkout — Razorpay will replace this mock when keys are configured.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {!data && !error ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
          {data ? (
            <>
              <div className="space-y-1 text-sm">
                <p className="font-medium">{data.invoice.organization.name}</p>
                <p className="text-muted-foreground">
                  {data.invoice.invoiceNumber} · {data.invoice.plan.planName}
                </p>
                <p className="text-2xl font-semibold tabular-nums">{formatInr(data.invoice.amount)}</p>
                <StatusBadge tone={genericStatusTone(data.invoice.status)}>{data.invoice.status}</StatusBadge>
              </div>
              {paid ? (
                <p className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-sm">
                  Payment received. Your organization plan is active.
                </p>
              ) : (
                <Button className="w-full" disabled={paying} onClick={() => void pay()}>
                  {paying ? "Processing…" : "Pay now (demo)"}
                </Button>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
