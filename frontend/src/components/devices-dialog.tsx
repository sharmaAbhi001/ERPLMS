import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { LoadError, LoadingBlock, PortalButton, StatusPill } from "@/components/portal/portal-kit";
import { apiDelete } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useApi } from "@/lib/use-api";

type SignIn = { id: number; signedInAt: string; lastUsedAt: string; current: boolean };

function when(value: string) {
  return `${formatDate(value)}, ${new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
}

/** Every place this account is signed in, opened from the account menu of any portal. */
export function DevicesDialog({ onClose }: { onClose: () => void }) {
  const { data, error, retry } = useApi<SignIn[]>("/auth/sessions");
  const [busy, setBusy] = useState(false);
  const others = data?.filter((s) => !s.current).length ?? 0;

  async function end(path: string, done: string) {
    setBusy(true);
    try {
      await apiDelete(path);
      toast.add({ title: done, type: "success" });
      retry();
    } catch (e) {
      toast.add({ title: e instanceof Error ? e.message : "Could not sign out. Try again.", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Where you are signed in</DialogTitle>
          <DialogDescription>
            If you don't recognise one, sign it out and change your password. A device you sign out can keep working for up to 15 minutes.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <LoadError what="your sign-ins" onRetry={retry} />
        ) : !data ? (
          <LoadingBlock className="h-40" />
        ) : (
          <>
            <ul className="divide-y">
              {data.map((s) => (
                <li key={s.id} className="flex min-h-16 items-center justify-between gap-3 py-3">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">Last used {when(s.lastUsedAt)}</p>
                    <p className="text-muted-foreground">Signed in {when(s.signedInAt)}</p>
                  </div>
                  {s.current ? (
                    <StatusPill tone="success">This device</StatusPill>
                  ) : (
                    <PortalButton
                      disabled={busy}
                      aria-label={`Sign out the device last used ${when(s.lastUsedAt)}`}
                      onClick={() => void end(`/auth/sessions/${s.id}`, "Device signed out")}
                    >
                      Sign out
                    </PortalButton>
                  )}
                </li>
              ))}
            </ul>
            {others > 1 ? (
              <PortalButton main disabled={busy} onClick={() => void end("/auth/sessions", "All other devices signed out")}>
                Sign out all {others} other devices
              </PortalButton>
            ) : others === 0 ? (
              <p className="text-sm text-muted-foreground">You are not signed in anywhere else.</p>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
