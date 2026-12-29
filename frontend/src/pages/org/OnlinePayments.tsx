import { useState, type FormEvent } from "react";
import { FormDialog } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadingBlock, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { API_URL, apiPut } from "@/lib/api";
import { useApi } from "@/lib/use-api";

type Account = { serverReady: boolean; enabled: boolean; keyId: string | null; testMode: boolean; hasWebhookSecret: boolean; webhookPath: string };
const problemText = (e: unknown) => (e instanceof Error ? e.message : "That did not work. Try again.");

/** Connects one school to its own Razorpay account, so fee money goes straight to the school. */
export function OnlinePayments({ schoolId }: { schoolId: number }) {
  const { data, error, retry } = useApi<Account>(`/fees/online/account?schoolId=${schoolId}`);
  const [form, setForm] = useState<{ keyId: string; keySecret: string; webhookSecret: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (error) return null; // the plan has no fees, or this person cannot set it up
  if (!data) return <LoadingBlock className="h-40" />;
  const webhook = `${new URL(API_URL, window.location.origin).origin}${data.webhookPath}`;

  async function save(body: Record<string, unknown>, done: string) {
    setSaving(true);
    setProblem(null);
    try {
      await apiPut("/fees/online/account", { schoolId, ...body });
      toast.add({ title: done, type: "success" });
      setForm(null);
      retry();
    } catch (e) {
      if (form) setProblem(problemText(e));
      else toast.add({ title: problemText(e), type: "error" });
    } finally {
      setSaving(false);
    }
  }

  const note = !data.serverReady
    ? "The server is not set up for this yet. Ask the person who runs it to set PAYMENT_KEYS_SECRET."
    : !data.enabled
      ? "Parents pay at the school office. Connect Razorpay to let them pay from their portal."
      : data.testMode
        ? "Connected with a test key. No real money moves until you use a live key."
        : "Parents can pay fees from their portal. The money goes to the school's Razorpay account.";
  return (
    <SectionCard title="Online payments" note={note}>
      <div className="grid gap-4 border-t px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={!data.enabled ? "neutral" : data.testMode ? "warning" : "success"}>{!data.enabled ? "Off" : data.testMode ? "Test only" : "On"}</StatusPill>
          {data.enabled && !data.hasWebhookSecret ? <StatusPill tone="warning">Webhook missing</StatusPill> : null}
        </div>
        {data.enabled ? (
          <div className="text-[13px] text-muted-foreground">
            <p>In Razorpay, add this webhook address for the event payment.captured. It makes sure a payment counts even if the parent closes the page.</p>
            <p className="mt-1 break-all text-foreground select-all">{webhook}</p>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <PortalButton disabled={!data.serverReady} onClick={() => { setProblem(null); setForm({ keyId: data.keyId ?? "", keySecret: "", webhookSecret: "" }); }}>{data.keyId ? "Change key" : "Connect Razorpay"}</PortalButton>
          {data.keyId ? <PortalButton disabled={saving} onClick={() => void save({ enabled: !data.enabled, keyId: data.keyId }, data.enabled ? "Online payments are off" : "Online payments are on")}>{data.enabled ? "Turn off" : "Turn on"}</PortalButton> : null}
        </div>
      </div>
      {form ? (
        <FormDialog open onOpenChange={(v) => !v && setForm(null)} title="Connect Razorpay" description="Find both keys in Razorpay under Account and Settings, API keys. We check them before saving." onSubmit={(e: FormEvent) => { e.preventDefault(); void save({ enabled: true, keyId: form.keyId.trim(), keySecret: form.keySecret || undefined, webhookSecret: form.webhookSecret || undefined }, "Razorpay is connected"); }} submitLabel={saving ? "Checking…" : "Connect"} saving={saving} error={problem}>
          <FormField label="Key ID" htmlFor="rzp-key"><Input id="rzp-key" required autoComplete="off" placeholder="rzp_live_…" value={form.keyId} onChange={(e) => setForm({ ...form, keyId: e.target.value })} /></FormField>
          <FormField label={data.keyId ? "Key secret (leave empty to keep the saved one)" : "Key secret"}><PasswordInput required={!data.keyId || form.keyId.trim() !== data.keyId} autoComplete="new-password" value={form.keySecret} onChange={(e) => setForm({ ...form, keySecret: e.target.value })} /></FormField>
          <FormField label={data.hasWebhookSecret ? "Webhook secret (leave empty to keep the saved one)" : "Webhook secret"}><PasswordInput minLength={8} autoComplete="new-password" value={form.webhookSecret} onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })} /></FormField>
          <p className="text-[13px] text-muted-foreground">The webhook secret is a password you choose. Type the same one here and in Razorpay. Secrets are stored locked and are never shown again.</p>
        </FormDialog>
      ) : null}
    </SectionCard>
  );
}
