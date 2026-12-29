import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { TableCard, TableEmpty, TableSkeleton } from "@/components/data-kit";
import { LoadError, PortalButton, StatusPill } from "@/components/portal/portal-kit";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatINR } from "@/lib/format";
import { useApi } from "@/lib/use-api";

type Family = {
  enrollmentId: number; studentId: number; name: string; className: string; amount: number; since: string;
  remindedAt: string | null; hasLogin: boolean; canRemind: boolean;
};

const SHOWN = 50;
const families = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "family" : "families"}`;

/** Who is late with fees, and one button that reminds them all in the app. */
export function OverdueFees({ schoolId, academicYearId }: { schoolId: number; academicYearId: number }) {
  const canSend = useAuth().hasPermission("school.fees.manage");
  const { data, error, retry } = useApi<Family[]>(`/fees/reports/overdue?schoolId=${schoolId}&academicYearId=${academicYearId}`);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [all, setAll] = useState(false);

  if (error) return <LoadError what="overdue fees" onRetry={retry} />;
  const total = data?.reduce((sum, f) => sum + f.amount, 0) ?? 0;
  const ready = data?.filter((f) => f.canRemind).length ?? 0;
  const noLogin = data?.filter((f) => !f.hasLogin).length ?? 0;

  async function send() {
    setSending(true);
    try {
      const { reminded } = await apiPost<{ reminded: number }>("/fees/reminders", { schoolId, academicYearId });
      toast.add({ title: `Reminder sent to ${families(reminded)}`, type: "success" });
      setAsking(false);
      retry();
    } catch (e) {
      toast.add({ title: e instanceof Error ? e.message : "The reminders could not be sent. Try again.", type: "error" });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <TableCard
        title="Fees past their due date"
        description={!data ? "Loading" : !data.length ? "Nobody is late" : `${families(data.length)} owe ${formatINR(total)}, most owed first`}
        toolbar={
          canSend && data?.length ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {ready ? `${families(ready)} can be reminded now.` : "Everyone with a login was reminded in the last 7 days."}
                {noLogin ? ` ${families(noLogin)} ${noLogin === 1 ? "has" : "have"} no login, so please call them.` : ""}
              </p>
              <PortalButton main disabled={!ready} onClick={() => setAsking(true)}>Send reminders</PortalButton>
            </div>
          ) : undefined
        }
      >
        {!data ? (
          <TableSkeleton rows={8} cols={5} />
        ) : !data.length ? (
          <TableEmpty icon={CheckCircle2} title="No overdue fees" description="Every fee that was due has been paid. New ones show here the day after their due date." />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Student</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead className="text-right">Overdue</TableHead>
                  <TableHead>Late since</TableHead>
                  <TableHead>Reminder</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(all ? data : data.slice(0, SHOWN)).map((f) => (
                  <TableRow key={f.enrollmentId}>
                    <TableCell className="font-medium"><Link className="underline-offset-4 hover:underline" to={`../students/${f.studentId}`}>{f.name}</Link></TableCell>
                    <TableCell>{f.className}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatINR(f.amount)}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(f.since)}</TableCell>
                    <TableCell>
                      {!f.hasLogin ? (
                        <StatusPill tone="warning">No login, call them</StatusPill>
                      ) : f.remindedAt ? (
                        <StatusPill tone="success">Sent {formatDate(f.remindedAt)}</StatusPill>
                      ) : (
                        <StatusPill tone="neutral">Not sent</StatusPill>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {!all && data.length > SHOWN ? (
              <div className="border-t p-4 text-center">
                <PortalButton onClick={() => setAll(true)}>Show all {families(data.length)}</PortalButton>
              </div>
            ) : null}
          </>
        )}
      </TableCard>
      <Dialog open={asking} onOpenChange={(open) => !open && !sending && setAsking(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remind {families(ready)}?</DialogTitle>
            <DialogDescription>
              The student and parents see how much is overdue in their app inbox. No SMS or email is sent. They will not be reminded again for 7 days.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <PortalButton disabled={sending} onClick={() => setAsking(false)}>Cancel</PortalButton>
            <PortalButton main disabled={sending} onClick={() => void send()}>{sending ? "Sending…" : "Send reminders"}</PortalButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
