import { useSay } from "@/lib/words";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/form-field";
import { PortalButton, SectionCard } from "@/components/portal/portal-kit";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { apiPost } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { openCheckout } from "@/lib/razorpay-checkout";
import { useApi } from "@/lib/use-api";

type Status = { enabled: false } | { enabled: true; keyId: string; fees: number; exam: number };

/** Lets a family pay part or all of what is open, straight to the school's own account. */
export function PayOnline({ schoolId, enrollmentId, name, schoolName, onPaid, title }: { title?: string;  schoolId: number; enrollmentId: number; name: string; schoolName: string; onPaid: () => void }) {
  const w = useSay();
  const { data, retry } = useApi<Status>(`/fees/online/status?schoolId=${schoolId}&enrollmentId=${enrollmentId}`);
  const [forExam, setForExam] = useState<boolean | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  if (!data.enabled) return <SectionCard title={w("How to pay")} note={w("This school does not take online payments yet. Please pay at the school office.")}><span /></SectionCard>;
  if (data.fees + data.exam < 1) return null;
  const exam = forExam ?? data.fees < 1;
  const open = exam ? data.exam : data.fees;
  const amount = Number(typed ?? open);

  async function pay(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const order = await apiPost<{ orderId: string; keyId: string; amount: number; currency: string }>("/fees/online/order", { schoolId, studentEnrollmentId: enrollmentId, amount, examOnly: exam });
      const result = await openCheckout(order, { name: schoolName, description: `${exam ? "Exam fees" : "School fees"} of ${name}` });
      if (!result) {
        toast.add({ title: w("Payment not finished"), description: w("No receipt was made. If money left your account, it will show here soon."), type: "info" });
        return;
      }
      try {
        const done = await apiPost<{ receiptNumber: string | null }>("/fees/online/confirm", { schoolId, orderId: result.razorpay_order_id, paymentId: result.razorpay_payment_id, signature: result.razorpay_signature });
        toast.add({ title: w("{{amount}} paid", { amount: formatINR(amount) }), description: done.receiptNumber ? w("Receipt {{no}}", { no: done.receiptNumber }) : undefined, type: "success" });
      } catch {
        // Razorpay took the money; its own message to us finishes the job.
        toast.add({ title: w("Payment sent, receipt on its way"), description: w("Do not pay again. Open this page in a few minutes to see the receipt."), type: "info" });
      }
      setTyped(null);
      retry();
      onPaid();
    } catch (err) {
      toast.add({ title: err instanceof Error ? err.message : w("The payment could not start. Try again."), type: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard title={title ?? w("Pay online")} note={w(exam ? "{{amount}} is left to pay for exams. You can pay a part of it." : "{{amount}} is left to pay. You can pay a part of it.", { amount: formatINR(open) })}>
      <form onSubmit={(e) => void pay(e)} className="flex flex-wrap items-end gap-3 border-t px-5 py-4">
        {data.fees >= 1 && data.exam >= 1 ? (
          <FormField label={w("Pay for")} className="w-auto"><NativeSelect value={exam ? "exam" : "fees"} onChange={(e) => { setForExam(e.target.value === "exam"); setTyped(null); }}><option value="fees">{w("School fees")}, {formatINR(data.fees)}</option><option value="exam">{w("Exam fees")}, {formatINR(data.exam)}</option></NativeSelect></FormField>
        ) : null}
        <FormField label={w("Amount (₹)")} className="w-40" htmlFor={`pay-${enrollmentId}`}><Input id={`pay-${enrollmentId}`} required type="number" min={1} max={open} step="0.01" value={typed ?? open} onChange={(e) => setTyped(e.target.value)} /></FormField>
        <PortalButton main type="submit" disabled={busy || !(amount >= 1)}>{busy ? w("Paying…") : w("Pay {{amount}}", { amount: formatINR(amount || 0) })}</PortalButton>
      </form>
    </SectionCard>
  );
}
