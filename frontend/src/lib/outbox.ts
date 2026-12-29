import { create } from "zustand";
import { ApiError, CRITICAL_WAIT_MS, isPassing, postCritical } from "@/lib/api";
import { say } from "@/lib/words";

/**
 * Attendance and fee payments that must never be lost. Each one is written on this device
 * first and then sent with its own key. It leaves the device only when the school server
 * says it is saved, so a lost connection, a closed tab or a second try cannot lose it or
 * save it twice.
 */
export type SavedItem = {
  /** The Idempotency-Key: the same on every try. */
  key: string;
  kind: "attendance" | "fee";
  path: string;
  body: Record<string, unknown>;
  /** What to show about it, in the reader's own words. */
  about: { name?: string; className?: string; date?: string; amount?: number };
  /** Two items with the same subject: the newer replaces the older one (a register), or both stay (money). */
  subject: string;
  /** Page where the result can be seen. */
  link?: string;
  at: string;
  /** Set while a tab is sending it, so it is neither shown as stuck nor sent by another tab. */
  busyUntil?: number;
  /** The first send failed, so the person has been told about it. */
  told?: boolean;
  state: "waiting" | "problem" | "sent";
  problem?: string;
  /** Someone else saved the same register meanwhile. */
  changed?: boolean;
  receipt?: string;
};
export type NewItem = Pick<SavedItem, "kind" | "path" | "body" | "about" | "subject" | "link">;

const storeKey = (userId: number) => `erplms-unsent:${userId}`;
/** Money taken more than this long ago is booked with the time it was taken. */
const LATE_MS = 2 * 60_000;

type Outbox = { userId: number | null; items: SavedItem[]; sending: boolean };
export const useOutbox = create<Outbox>(() => ({ userId: null, items: [], sending: false }));

function read(userId: number): SavedItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(storeKey(userId)) ?? "[]") as SavedItem[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Always starts from what is on the device, because another tab may have changed it. */
function change(userId: number, fn: (items: SavedItem[]) => SavedItem[]): boolean {
  const items = fn(read(userId));
  let kept = true;
  try {
    if (items.length) localStorage.setItem(storeKey(userId), JSON.stringify(items));
    else localStorage.removeItem(storeKey(userId));
  } catch {
    kept = false;
  }
  if (kept && useOutbox.getState().userId === userId) useOutbox.setState({ items });
  return kept;
}
const patch = (userId: number, key: string, more: Partial<SavedItem>) => change(userId, (l) => l.map((i) => (i.key === key ? { ...i, ...more } : i)));
const drop = (userId: number, key: string) => change(userId, (l) => l.filter((i) => i.key !== key));

export function newKey(): string {
  // randomUUID is missing on plain http addresses, which some schools use inside the building.
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Shows this person's items, and follows changes made in other tabs. */
export function openOutbox(userId: number | null) {
  useOutbox.setState({ userId, items: userId ? read(userId) : [] });
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    const { userId } = useOutbox.getState();
    if (userId && e.key === storeKey(userId)) useOutbox.setState({ items: read(userId) });
  });
}

const isBusy = (i: SavedItem) => (i.busyUntil ?? 0) > Date.now();
/** Items the person should know about; one that is being sent for the first time is not a worry yet. */
export const unsent = (items: SavedItem[]) => items.filter((i) => i.state !== "sent" && (i.told || !isBusy(i)));

/** Worth keeping: the server did not say no, it only could not answer, or the sign-in ran out. */
const keepIt = (e: unknown) => isPassing(e) || (e instanceof ApiError && e.status === 401);

/**
 * Sends one critical save: three tries, all with one key. If none gets an answer it stays on
 * this device and is sent later. A clear "no" from the server is thrown, for the form to show.
 */
export async function sendOrKeep<T>(item: NewItem): Promise<{ sent: true; data: T } | { sent: false }> {
  const { userId } = useOutbox.getState();
  if (!userId) throw new ApiError(say("Please sign in again."), 401);
  const saved: SavedItem = { ...item, key: newKey(), at: new Date().toISOString(), state: "waiting", busyUntil: Date.now() + CRITICAL_WAIT_MS };
  const kept = change(userId, (l) => [...l, saved]);
  try {
    const data = await postCritical<T>(item.path, item.body, saved.key);
    // An older copy of the same register is now out of date.
    change(userId, (l) => l.filter((i) => i.key !== saved.key && !(item.kind === "attendance" && i.subject === item.subject)));
    return { sent: true, data };
  } catch (e) {
    if (!keepIt(e)) {
      drop(userId, saved.key);
      throw e;
    }
    if (!kept) throw new ApiError(say("Not sent, and this device has no room to keep it. Do not close this page. Try again."), 0);
    change(userId, (l) => l.filter((i) => i.key === saved.key || !(item.kind === "attendance" && i.subject === item.subject)).map((i) => (i.key === saved.key ? { ...i, busyUntil: undefined, told: true } : i)));
    return { sent: false };
  }
}

export type SyncResult = { sent: SavedItem[]; problems: SavedItem[] };
/** Told after each round that sent something, so open pages can load the new figures. */
export const SENT_EVENT = "erplms-sent";

/** Sends what is waiting, oldest first. Stops at the first sign that the server cannot be reached. */
export async function sendWaiting(): Promise<SyncResult> {
  const result: SyncResult = { sent: [], problems: [] };
  const { userId, sending } = useOutbox.getState();
  if (!userId || sending) return result;
  useOutbox.setState({ sending: true });
  try {
    for (const { key } of read(userId)) {
      const item = read(userId).find((i) => i.key === key);
      if (!item || item.state !== "waiting" || isBusy(item)) continue;
      if (useOutbox.getState().userId !== userId) break;
      patch(userId, key, { busyUntil: Date.now() + CRITICAL_WAIT_MS });
      const late = item.kind === "fee" && Date.now() - Date.parse(item.at) > LATE_MS;
      try {
        const data = await postCritical<{ payment?: { receiptNumber?: string } }>(item.path, late ? { ...item.body, paidAt: item.at } : item.body, key);
        const done: SavedItem = { ...item, state: "sent", receipt: data?.payment?.receiptNumber, busyUntil: undefined };
        // The cashier still has to hand over a receipt, so a sent payment stays in the list until it is cleared.
        if (item.kind === "fee") patch(userId, key, done);
        else drop(userId, key);
        result.sent.push(done);
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        const stuck = !keepIt(e) || status === 500;
        const more: Partial<SavedItem> = stuck
          ? { state: "problem", problem: e instanceof Error ? e.message : undefined, changed: e instanceof ApiError && (e.details as { reason?: string } | undefined)?.reason === "CHANGED", busyUntil: undefined }
          : { busyUntil: undefined };
        patch(userId, key, more);
        if (!stuck) break;
        result.problems.push({ ...item, ...more });
      }
    }
  } finally {
    useOutbox.setState({ sending: false });
  }
  if (result.sent.length && typeof window !== "undefined") window.dispatchEvent(new Event(SENT_EVENT));
  return result;
}

function withUser(fn: (userId: number) => void) {
  const { userId } = useOutbox.getState();
  if (userId) fn(userId);
}
export const removeItem = (key: string) => withUser((u) => void drop(u, key));
export const clearSent = () => withUser((u) => void change(u, (l) => l.filter((i) => i.state !== "sent")));
/** Same key: if the server did save it after all, this only fetches the answer. */
export const tryAgain = (key: string) => withUser((u) => void patch(u, key, { state: "waiting", problem: undefined, busyUntil: undefined }));
/** Replaces the other person's register on purpose. It is a new decision, so it gets a new key. */
export const replaceTheirs = (key: string) =>
  withUser((u) => void change(u, (l) => l.map((i) => (i.key === key ? { ...i, key: newKey(), body: { ...i.body, basedOn: undefined }, state: "waiting", problem: undefined, changed: false, busyUntil: undefined } : i))));
