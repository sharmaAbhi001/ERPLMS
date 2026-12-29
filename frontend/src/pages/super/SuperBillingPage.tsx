import { useEffect, useState } from "react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { StatusBadge, genericStatusTone } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { formatInr } from "@/components/plan-cards";
import { SubscriptionPayments } from "@/pages/super/SubscriptionPayments";
import { printBillingInvoice } from "@/lib/billing-invoice-print";

type Invoice = {
  id: number;
  invoiceNumber: string;
  amount: string | number;
  status: string;
  dueAt?: string | null;
  paidAt?: string | null;
  billingName?: string | null;
  billingPhone?: string | null;
  organization: { id: number; name: string; slug: string };
  plan: { planCode: string; planName: string };
  paymentLinks?: Array<{ url: string; status: string }>;
};

export function SuperBillingPage() {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const q = status ? `?status=${status}` : "";
      setRows(await apiGet<Invoice[]>(`/billing${q}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function voidInvoice(id: number) {
    if (!window.confirm("Void this invoice and cancel its payment link?")) return;
    await apiPost(`/billing/${id}/void`, {});
    await load();
  }

  function whatsapp(inv: Invoice) {
    const link = inv.paymentLinks?.[0]?.url;
    if (!link || !inv.billingPhone) return;
    const digits = inv.billingPhone.replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const text = encodeURIComponent(
      `ERPLMS invoice ${inv.invoiceNumber} for ${inv.organization.name}. Amount: ${formatInr(inv.amount)}. Pay: ${link}`,
    );
    window.open(`https://wa.me/${phone}?text=${text}`, "_blank");
  }

  return (
    <div className="grid gap-4">
      <PageHeader
        icon={PAGE_ICONS.org}
        title="Billing"
        description="Plan invoices and their payment links."
      />
      <SubscriptionPayments />
      <NativeSelect className="max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">All statuses</option>
        <option value="ISSUED">Issued</option>
        <option value="PAID">Paid</option>
        <option value="COMPLIMENTARY">Complimentary</option>
        <option value="VOID">Void</option>
        <option value="OVERDUE">Overdue</option>
      </NativeSelect>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="space-y-2">
        {rows.map((inv) => (
          <Card key={inv.id} size="sm">
            <CardHeader className="border-b">
              <CardTitle className="text-base">
                {inv.organization.name} · {inv.invoiceNumber}
              </CardTitle>
              <CardDescription>
                {inv.plan.planName} · {formatInr(inv.amount)}
              </CardDescription>
              <StatusBadge tone={genericStatusTone(inv.status)} className="w-fit">
                {inv.status}
              </StatusBadge>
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
                    organizationName: inv.organization.name,
                    billingName: inv.billingName,
                    paidAt: inv.paidAt,
                    dueAt: inv.dueAt,
                  })
                }
              >
                Print
              </Button>
              {inv.paymentLinks?.[0]?.url ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void navigator.clipboard.writeText(inv.paymentLinks![0].url)}
                  >
                    Copy link
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => whatsapp(inv)}>
                    WhatsApp
                  </Button>
                </>
              ) : null}
              {inv.status === "ISSUED" ? (
                <Button size="sm" variant="ghost" onClick={() => void voidInvoice(inv.id)}>
                  Void
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
