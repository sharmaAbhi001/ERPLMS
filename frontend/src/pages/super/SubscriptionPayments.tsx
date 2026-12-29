import { useState } from "react";
import { LoadError, LoadingBlock, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { RazorpayKeyDialog, type RazorpayKeyInput } from "@/components/razorpay-key-dialog";
import { toast } from "@/components/ui/toast";
import { API_URL, apiPut } from "@/lib/api";
import { useApi } from "@/lib/use-api";

type Account = { serverReady: boolean; keyId: string | null; testMode: boolean; hasWebhookSecret: boolean; savedHere: boolean; practice: boolean; openLinks: number; webhookPath: string };

/** The platform's own Razorpay account, for subscription money. Each school has its own for fees. */
export function SubscriptionPayments() {
  const { data, error, retry } = useApi<Account>("/billing/account");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (error) return <LoadError what="the subscription payment settings" onRetry={retry} />;
  if (!data) return <LoadingBlock className="h-40" />;

  async function save(input: RazorpayKeyInput) {
    setSaving(true);
    setProblem(null);
    try {
      await apiPut("/billing/account", input);
      toast.add({ title: "Razorpay is connected", type: "success" });
      setOpen(false);
      retry();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That did not work. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const note = data.keyId
    ? data.testMode
      ? "Connected with a test key. No real money moves until you use a live key."
      : "Organizations pay their plan invoices into your Razorpay account."
    : data.practice
      ? "Not connected. Payment links open a practice page that marks the invoice paid without taking money."
      : "Not connected. You cannot send a paid invoice until you connect Razorpay.";
  return (
    <SectionCard title="Subscription payments" note={note}>
      <div className="grid gap-4 border-t px-5 py-4">
        <div><StatusPill tone={data.keyId ? (data.testMode ? "warning" : "success") : "danger"}>{data.keyId ? (data.testMode ? "Test only" : "On") : data.practice ? "Practice only" : "Off"}</StatusPill></div>
        {data.keyId ? (
          <div className="text-[13px] text-muted-foreground">
            <p>In Razorpay, add this webhook address for the event payment_link.paid. Without it a paid invoice stays unpaid here.</p>
            <p className="mt-1 break-all text-foreground select-all">{`${new URL(API_URL, window.location.origin).origin}${data.webhookPath}`}</p>
          </div>
        ) : null}
        <p className="text-[13px] text-muted-foreground">
          {data.serverReady ? "This is only for plan money. School fees go to each school's own account, which the owner connects on the school page." : "The server is not set up for this yet. Set PAYMENT_KEYS_SECRET on it first."}
        </p>
        <div>
          <PortalButton disabled={!data.serverReady} onClick={() => { setProblem(null); setOpen(true); }}>{data.keyId ? "Change key" : "Connect Razorpay"}</PortalButton>
        </div>
      </div>
      {open ? (
        <RazorpayKeyDialog
          savedKeyId={data.savedHere ? data.keyId : null}
          hasWebhookSecret={data.savedHere}
          webhookRequired
          note={data.openLinks ? `${data.openLinks === 1 ? "1 unpaid invoice has" : `${data.openLinks} unpaid invoices have`} a Razorpay link. If you change to another account, void those invoices first.` : undefined}
          saving={saving}
          error={problem}
          onSave={(input) => void save(input)}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </SectionCard>
  );
}
