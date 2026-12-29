import { useState, type FormEvent } from "react";
import { FormDialog } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";

export type RazorpayKeyInput = { keyId: string; keySecret?: string; webhookSecret?: string };

/** The one form for connecting a Razorpay account, for the platform and for a school. */
export function RazorpayKeyDialog({ savedKeyId, hasWebhookSecret, webhookRequired, note, saving, error, onSave, onClose }: {
  savedKeyId: string | null;
  hasWebhookSecret: boolean;
  webhookRequired?: boolean;
  note?: string;
  saving: boolean;
  error: string | null;
  onSave: (input: RazorpayKeyInput) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({ keyId: savedKeyId ?? "", keySecret: "", webhookSecret: "" });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave({ keyId: form.keyId.trim(), keySecret: form.keySecret || undefined, webhookSecret: form.webhookSecret || undefined });
  };
  return (
    <FormDialog open onOpenChange={(v) => !v && onClose()} title="Connect Razorpay" description="Find both keys in Razorpay under Account and Settings, API keys. We check them before saving." onSubmit={submit} submitLabel={saving ? "Checking…" : "Connect"} saving={saving} error={error}>
      {note ? <p className="text-sm">{note}</p> : null}
      <FormField label="Key ID" htmlFor="rzp-key"><Input id="rzp-key" required autoComplete="off" placeholder="rzp_live_…" value={form.keyId} onChange={(e) => setForm({ ...form, keyId: e.target.value })} /></FormField>
      <FormField label={savedKeyId ? "Key secret (leave empty to keep the saved one)" : "Key secret"}><PasswordInput required={!savedKeyId || form.keyId.trim() !== savedKeyId} autoComplete="new-password" value={form.keySecret} onChange={(e) => setForm({ ...form, keySecret: e.target.value })} /></FormField>
      <FormField label={hasWebhookSecret ? "Webhook secret (leave empty to keep the saved one)" : "Webhook secret"}><PasswordInput required={webhookRequired && !hasWebhookSecret} minLength={8} autoComplete="new-password" value={form.webhookSecret} onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })} /></FormField>
      <p className="text-[13px] text-muted-foreground">The webhook secret is a password you choose. Type the same one here and in Razorpay. Secrets are stored locked and are never shown again.</p>
    </FormDialog>
  );
}
