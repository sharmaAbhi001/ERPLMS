import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CloudOff, CloudUpload, CircleCheck } from "lucide-react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PortalButton, StatusPill } from "@/components/portal/portal-kit";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth";
import { formatDate, formatINR, uiLocale } from "@/lib/format";
import { clearSent, removeItem, replaceTheirs, sendWaiting, tryAgain, unsent, useOutbox, type SavedItem } from "@/lib/outbox";
import { useSay } from "@/lib/words";

const EVERY_MS = 30_000;

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const now = () => setOnline(navigator.onLine);
    window.addEventListener("online", now);
    window.addEventListener("offline", now);
    return () => {
      window.removeEventListener("online", now);
      window.removeEventListener("offline", now);
    };
  }, []);
  return online;
}

/**
 * Nothing at all on a normal day. When the internet is gone, or attendance or fees are still
 * on this device, it says so on every page and sends them as soon as it can.
 */
export function UnsentBar() {
  const w = useSay();
  const online = useOnline();
  const { items, sending } = useOutbox();
  const [open, setOpen] = useState(false);
  const left = unsent(items);
  const problems = left.filter((i) => i.state === "problem").length;
  const waiting = left.length - problems;
  const sent = items.filter((i) => i.state === "sent").length;

  const send = useCallback(async () => {
    const { sent: done, problems: failed } = await sendWaiting();
    if (done.length) toast.add({ title: done.length === 1 ? w("1 saved item was sent to the school") : w("{{n}} saved items were sent to the school", { n: done.length }), type: "success" });
    if (failed.length) toast.add({ title: w("Something could not be saved. Open the list to fix it."), type: "error" });
  }, [w]);

  const pending = items.some((i) => i.state === "waiting");
  useEffect(() => {
    if (!pending) return;
    const now = () => void send();
    now();
    const timer = setInterval(now, EVERY_MS);
    window.addEventListener("online", now);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", now);
    };
  }, [pending, send]);

  if (online && !left.length && !sent) return null;
  const Icon = left.length ? CloudUpload : online ? CircleCheck : CloudOff;
  return (
    <>
      <div className={`mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[12px] border px-5 py-3 text-sm ${problems ? "bg-destructive-soft text-destructive" : left.length || !online ? "bg-warning-soft text-warning-foreground" : "bg-success-soft text-success-foreground"}`}>
        <Icon aria-hidden className="size-5 shrink-0" />
        <p role="status" className="min-w-0 flex-1 basis-56">
          {problems
            ? problems === 1 ? w("1 saved item needs your help. It was not saved at school.") : w("{{n}} saved items need your help. They were not saved at school.", { n: problems })
            : waiting
              ? waiting === 1 ? w("1 item is saved on this device and not sent yet. It is sent by itself when the internet is back.") : w("{{n}} items are saved on this device and not sent yet. They are sent by themselves when the internet is back.", { n: waiting })
              : online
                ? sent === 1 ? w("1 fee payment was sent. Its receipt is ready.") : w("{{n}} fee payments were sent. Their receipts are ready.", { n: sent })
                : w("No internet. What you see may be old.")}
        </p>
        {items.length ? <PortalButton onClick={() => setOpen(true)}>{w("See the list")}</PortalButton> : null}
      </div>
      <Dialog open={open && items.length > 0} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90svh] gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="border-b px-6 py-5">
            <DialogTitle>{w("Saved on this device")}</DialogTitle>
            <DialogDescription>{w("Keep this browser's data until everything here is sent. Nothing is ever saved twice.")}</DialogDescription>
          </DialogHeader>
          <ul className="max-h-[60svh] divide-y overflow-y-auto">
            {items.map((i) => <Row key={i.key} item={i} onClose={() => setOpen(false)} />)}
          </ul>
          <div className="flex flex-wrap justify-end gap-3 border-t px-6 py-4">
            {sent ? <PortalButton onClick={clearSent}>{w("Clear sent payments")}</PortalButton> : null}
            {waiting ? <PortalButton main disabled={sending} onClick={() => void send()}>{sending ? <Spinner data-icon="inline-start" /> : null}{w("Send now")}</PortalButton> : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Row({ item, onClose }: { item: SavedItem; onClose: () => void }) {
  const w = useSay();
  const [sure, setSure] = useState(false);
  const { about } = item;
  const fee = item.kind === "fee";
  const when = new Date(item.at).toLocaleString(uiLocale(), { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  return (
    <li className="px-6 py-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium break-words">{fee ? w("{{amount}} from {{name}}", { amount: formatINR(about.amount ?? 0), name: about.name }) : w("Attendance of {{class}}", { class: about.className })}</p>
          <p className="text-[13px] text-muted-foreground">{fee ? w("Taken {{when}}", { when }) : w("For {{date}}, saved {{when}}", { date: formatDate(about.date), when })}</p>
        </div>
        <StatusPill tone={item.state === "problem" ? "danger" : item.state === "sent" ? "success" : "warning"}>{item.state === "problem" ? w("Needs help") : item.state === "sent" ? w("Sent") : w("Waiting")}</StatusPill>
      </div>
      {item.state === "sent" ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {item.receipt ? <p>{w("Receipt {{no}}", { no: item.receipt })}</p> : null}
          {item.link ? <PortalButton nativeButton={false} render={<Link to={item.link} onClick={onClose} />}>{w("Open to print")}</PortalButton> : null}
        </div>
      ) : null}
      {item.state === "problem" ? <p className="mt-2 text-destructive">{item.changed ? w("Someone else saved this attendance after you opened it. Choose which one to keep.") : item.problem}</p> : null}
      {item.state !== "sent" && sure ? (
        <div className="mt-3">
          <p>{fee ? w("Remove it only if the money was given back or already entered. It cannot be brought back.") : w("Your marks for this day will be lost.")}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <PortalButton onClick={() => setSure(false)}>{w("Keep it")}</PortalButton>
            <PortalButton className="text-destructive" onClick={() => removeItem(item.key)}>{w("Yes, remove it")}</PortalButton>
          </div>
        </div>
      ) : item.state !== "sent" ? (
        <div className="mt-3 flex flex-wrap gap-3">
          {item.changed ? <PortalButton onClick={() => replaceTheirs(item.key)}>{w("Use mine")}</PortalButton> : item.state === "problem" ? <PortalButton onClick={() => tryAgain(item.key)}>{w("Try again")}</PortalButton> : null}
          <PortalButton onClick={() => (item.changed ? removeItem(item.key) : setSure(true))}>{item.changed ? w("Keep theirs") : w("Remove")}</PortalButton>
        </div>
      ) : null}
    </li>
  );
}

/** Sign out, after saying so when something has not reached the school yet. */
export function useSignOut() {
  const w = useSay();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const left = unsent(useOutbox((s) => s.items)).length;
  const [asking, setAsking] = useState(false);
  const leave = async () => {
    await logout();
    navigate("/login");
  };
  const signOut = () => (left ? setAsking(true) : void leave());
  const dialog = (
    <AlertDialog open={asking} onOpenChange={setAsking}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{left === 1 ? w("1 item is not sent yet") : w("{{n}} items are not sent yet", { n: left })}</AlertDialogTitle>
          <AlertDialogDescription>{w("They stay on this device and are sent the next time you sign in here. On another device they will be missing.")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{w("Stay signed in")}</AlertDialogCancel>
          <PortalButton main onClick={() => void leave()}>{w("Sign out anyway")}</PortalButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { signOut, dialog };
}
