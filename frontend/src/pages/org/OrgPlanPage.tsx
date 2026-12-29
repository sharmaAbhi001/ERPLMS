import { useState } from "react";
import { Check, Minus } from "lucide-react";
import { LoadError, LoadingBlock, PageMessage, PortalButton, SectionCard, StatusPill, type PillTone } from "@/components/portal/portal-kit";
import { ReportPage } from "@/components/portal/report-kit";
import { PlanCards, toPlanCardModels } from "@/components/plan-cards";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { printBillingInvoice } from "@/lib/billing-invoice-print";
import { formatDate, formatINR } from "@/lib/format";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";

type PlanReport = {
  plan: { code: string; name: string; endsOn: string } | null;
  modules: Array<{ code: string; name: string }>;
  schools: Array<{ id: number; name: string; modules: string[] }>;
};
type Invoice = {
  id: number; invoiceNumber: string; amount: string | number; status: string; dueAt?: string | null; paidAt?: string | null; createdAt: string;
  billingName?: string | null; plan: { planName: string }; paymentLinks?: Array<{ url: string; status: string }>;
};

const INVOICE_STATUS: Record<string, { label: string; tone: PillTone }> = {
  DRAFT: { label: "Not sent yet", tone: "neutral" },
  ISSUED: { label: "To pay", tone: "warning" },
  OVERDUE: { label: "Late, please pay", tone: "danger" },
  PAID: { label: "Paid", tone: "success" },
  COMPLIMENTARY: { label: "Free", tone: "success" },
  VOID: { label: "Cancelled", tone: "neutral" },
};
const isOpen = (i: Invoice) => i.status === "ISSUED" || i.status === "OVERDUE";
const head = "h-11 bg-transparent text-[13px] font-medium tracking-normal normal-case";

export function OrgPlanPage() {
  const { apiPath } = useOrgScope();
  const report = useApi<PlanReport>(apiPath("/org-reports/plan"));
  const invoices = useApi<Invoice[]>("/billing/org/mine");
  const [comparing, setComparing] = useState(false);
  const { data } = report;
  const title = "Plan and billing";

  if (report.error) return <ReportPage title={title}><LoadError what="your plan" onRetry={report.retry} /></ReportPage>;
  if (!data) return <ReportPage title={title} summary="Loading your plan…"><LoadingBlock className="h-96" /><LoadingBlock className="h-56" /></ReportPage>;

  return (
    <ReportPage
      title={title}
      summary={data.plan ? `You are on the ${data.plan.name} plan until ${formatDate(data.plan.endsOn)}.` : "You have no active plan. Pay the open invoice below or ask your ERPLMS contact."}
      action={<PortalButton main onClick={() => setComparing(true)}>Compare plans</PortalButton>}
    >
      {data.schools.length ? (
        <SectionCard title="Modules by school" note="What each school can use today. To turn a module on or off, ask your ERPLMS contact.">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow className="border-t hover:bg-transparent">
                <TableHead className={`${head} pl-5`}>Module</TableHead>
                {data.schools.map((s) => <TableHead key={s.id} className={`${head} min-w-32 whitespace-normal`}>{s.name}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.modules.map((m) => (
                <TableRow key={m.code}>
                  <TableCell className="py-2.5 pl-5 font-medium">{m.name}</TableCell>
                  {data.schools.map((s) => (
                    <TableCell key={s.id} className="py-2.5">
                      {s.modules.includes(m.code) ? (
                        <span className="inline-flex items-center gap-1.5"><Check aria-hidden className="size-4 text-success-foreground" />On</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Minus aria-hidden className="size-4" />Off</span>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SectionCard>
      ) : (
        <PageMessage title="No schools yet" text="Once you add a school, you can see here which modules it can use." />
      )}
      <Invoices state={invoices} />
      {comparing ? <ComparePlans current={data.plan?.code ?? null} onClose={() => setComparing(false)} /> : null}
    </ReportPage>
  );
}

function Invoices({ state }: { state: ReturnType<typeof useApi<Invoice[]>> }) {
  if (state.error) return <LoadError what="your invoices" onRetry={state.retry} />;
  if (!state.data) return <LoadingBlock className="h-56" />;
  const rows = state.data;
  const open = rows.filter(isOpen);
  return (
    <SectionCard title="Invoices" note={open.length ? `${formatINR(open.reduce((t, i) => t + Number(i.amount), 0))} to pay` : rows.length ? "Nothing to pay" : undefined}>
      {!rows.length ? (
        <p className="px-5 pb-8 text-sm text-muted-foreground">No invoices yet. They appear here when ERPLMS sends you one.</p>
      ) : (
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow className="border-t hover:bg-transparent">
              <TableHead className={`${head} pl-5`}>Invoice</TableHead>
              <TableHead className={head}>Plan</TableHead>
              <TableHead className={`${head} text-right`}>Amount</TableHead>
              <TableHead className={`${head} pl-8`}>Status</TableHead>
              <TableHead className={`${head} pr-5`}><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((i) => {
              const status = INVOICE_STATUS[i.status] ?? { label: i.status.charAt(0) + i.status.slice(1).toLowerCase(), tone: "neutral" as const };
              const pay = isOpen(i) ? i.paymentLinks?.[0]?.url : undefined;
              return (
                <TableRow key={i.id}>
                  <TableCell className="py-3 pl-5">
                    <p className="font-medium">{i.invoiceNumber}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{i.paidAt ? `Paid ${formatDate(i.paidAt)}` : i.dueAt && isOpen(i) ? `Pay by ${formatDate(i.dueAt)}` : formatDate(i.createdAt)}</p>
                  </TableCell>
                  <TableCell className="py-3">{i.plan.planName}</TableCell>
                  <TableCell className="py-3 text-right tabular-nums">{Number(i.amount) ? formatINR(Number(i.amount)) : "Free"}</TableCell>
                  <TableCell className="py-3 pl-8"><StatusPill tone={status.tone}>{status.label}</StatusPill></TableCell>
                  <TableCell className="py-3 pr-5">
                    <div className="flex justify-end gap-2">
                      {pay ? <PortalButton nativeButton={false} render={<a href={pay} target="_blank" rel="noreferrer" aria-label={`Pay invoice ${i.invoiceNumber}`} />}>Pay</PortalButton> : null}
                      <PortalButton
                        aria-label={`Print invoice ${i.invoiceNumber}`}
                        onClick={() =>
                          printBillingInvoice({ invoiceNumber: i.invoiceNumber, amount: Number(i.amount), status: i.status, planName: i.plan.planName, billingName: i.billingName, paidAt: i.paidAt, dueAt: i.dueAt })
                        }
                      >
                        Print
                      </PortalButton>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}

function ComparePlans({ current, onClose }: { current: string | null; onClose: () => void }) {
  const plans = useApi<Parameters<typeof toPlanCardModels>[0]>("/plans");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-[min(1180px,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle>Compare plans</DialogTitle>
          <DialogDescription>To move to another plan, ask your ERPLMS contact. They send you an invoice with a payment link.</DialogDescription>
        </DialogHeader>
        {plans.error ? <LoadError what="the plans" onRetry={plans.retry} /> : plans.data ? <PlanCards plans={toPlanCardModels(plans.data)} currentPlanCode={current} /> : <LoadingBlock className="h-96" />}
      </DialogContent>
    </Dialog>
  );
}
