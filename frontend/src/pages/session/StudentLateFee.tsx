import { useState } from "react";
import { FormDialog } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { PortalButton } from "@/components/portal/portal-kit";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatINR } from "@/lib/format";
import { useApi } from "@/lib/use-api";

/** Shown only when part of what a student owes is a late fee. */
export function StudentLateFee({ schoolId, enrollmentId, name }: { schoolId: number; enrollmentId: number; name: string }) {
  const canEdit = useAuth().hasPermission("school.fees.manage");
  const { data } = useApi<{ amount: number }>(`/fees/late-fee/student?schoolId=${schoolId}&enrollmentId=${enrollmentId}`);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!data || data.amount <= 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border bg-warning-soft px-5 py-4 text-sm text-warning-foreground">
      <p>{formatINR(data.amount)} of what is unpaid is a late fee.</p>
      {canEdit ? <PortalButton onClick={() => setOpen(true)}>Remove late fee</PortalButton> : null}
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={`Remove ${formatINR(data.amount)} late fee?`}
        description={`${name} will not be charged a late fee again for these months.`}
        submitLabel={saving ? "Removing…" : "Remove late fee"}
        saving={saving}
        error={problem}
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setProblem(null);
          try {
            await apiPost("/fees/late-fee/remove", { schoolId, studentEnrollmentId: enrollmentId, reason });
            toast.add({ title: "Late fee removed", type: "success" });
            window.location.reload();
          } catch (err) {
            setProblem(err instanceof Error ? err.message : "That did not work. Try again.");
            setSaving(false);
          }
        }}
      >
        <FormField label="Reason"><Input required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
      </FormDialog>
    </div>
  );
}
