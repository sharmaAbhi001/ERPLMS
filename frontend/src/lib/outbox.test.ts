import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiGet, postCritical, setAccessToken, setAuthFailureHandler, silentRefresh } from "./api";
import { clearSent, openOutbox, removeItem, replaceTheirs, sendOrKeep, sendWaiting, tryAgain, unsent, useOutbox, type NewItem } from "./outbox";

const store = new Map<string, string>();
type Reply = [number, unknown?, Record<string, string>?] | "offline";
let replies: Reply[] = [];
let calls: Array<{ path: string; key: string | null; body: Record<string, unknown> }> = [];
const noWait = vi.fn(async () => {});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // The pauses between tries take no time here.
  vi.stubGlobal("setTimeout", (fn: () => void) => queueMicrotask(fn));
  store.clear();
  replies = [];
  calls = [];
  noWait.mockClear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
    calls.push({ path: new URL(url).pathname.replace(/^\/api/, ""), key: new Headers(o.headers).get("Idempotency-Key"), body: o.body ? JSON.parse(String(o.body)) : {} });
    const reply = replies.shift() ?? "offline";
    if (reply === "offline") throw new TypeError("Failed to fetch");
    const [status, data, headers] = reply;
    return new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, message: `no ${status}`, ...(data as object) }), { status, headers });
  });
  openOutbox(7);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setAuthFailureHandler(null);
  setAccessToken(null);
});

const fee = (amount = 500): NewItem => ({ kind: "fee", path: "/fees/payments", subject: "fee:3", about: { name: "Asha", amount }, body: { amount } });
const register = (mark: string): NewItem => ({ kind: "attendance", path: "/attendance", subject: "attendance:1", about: {}, body: { rows: mark, basedOn: "then" } });
const items = () => useOutbox.getState().items;

describe("staying signed in", () => {
  it("signs out only when the server says so", async () => {
    const out = vi.fn();
    setAuthFailureHandler(out);
    for (const reply of ["offline", [429], [500], [503]] as Reply[]) {
      replies = [reply];
      await expect(silentRefresh()).rejects.toBeInstanceOf(ApiError);
    }
    expect(out).not.toHaveBeenCalled();
    replies = [[401]];
    expect(await silentRefresh()).toBeNull();
    expect(out).toHaveBeenCalledTimes(1);
  });
  it("shows the connection error, not a sign-in error, when a token runs out while offline", async () => {
    const out = vi.fn();
    setAuthFailureHandler(out);
    replies = [[401], "offline"];
    await expect(apiGet("/students")).rejects.toMatchObject({ status: 0 });
    expect(out).not.toHaveBeenCalled();
  });
});

describe("critical saves", () => {
  it("tries three times with one key, then fails", async () => {
    replies = ["offline", [503], [500]];
    await expect(postCritical("/x", {}, "key-1", noWait)).rejects.toMatchObject({ status: 500 });
    expect(calls.map((c) => c.key)).toEqual(["key-1", "key-1", "key-1"]);
  });
  it("stops at the first success and at a clear no", async () => {
    replies = [[500], [200, { id: 1 }]];
    expect(await postCritical("/x", {}, "k", noWait)).toEqual({ id: 1 });
    replies = [[400]];
    await expect(postCritical("/x", {}, "k", noWait)).rejects.toMatchObject({ status: 400 });
    expect(calls).toHaveLength(3);
  });
  it("waits as long as the server asks", async () => {
    replies = [[429, {}, { "Retry-After": "4" }], [200, {}]];
    await postCritical("/x", {}, "k", noWait);
    expect(noWait).toHaveBeenCalledWith(4000);
  });
});

describe("saved on this device", () => {
  it("is written before it is sent, and leaves only when the school has it", async () => {
    let during = 0;
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (...a: Parameters<typeof fetch>) => {
      during = JSON.parse(store.get("erplms-unsent:7")!).length;
      return real(...a);
    });
    replies = [[201, { payment: { receiptNumber: "R1" } }]];
    expect(await sendOrKeep(fee())).toMatchObject({ sent: true });
    expect(during).toBe(1);
    expect(items()).toEqual([]);
    expect(store.size).toBe(0);
  });
  it("keeps it after three failed tries and later sends it with the same key and the time the money was taken", async () => {
    expect(await sendOrKeep(fee())).toEqual({ sent: false });
    expect(calls).toHaveLength(3);
    expect(unsent(items())).toHaveLength(1);
    const taken = items()[0]!.at;
    vi.setSystemTime(Date.now() + 3_600_000);
    replies = [[201, { payment: { receiptNumber: "R2" } }]];
    expect((await sendWaiting()).sent).toMatchObject([{ receipt: "R2" }]);
    expect(new Set(calls.map((c) => c.key)).size).toBe(1);
    expect(calls[3]!.body).toEqual({ amount: 500, paidAt: taken });
    expect(items()).toMatchObject([{ state: "sent", receipt: "R2" }]);
    await sendWaiting();
    expect(calls).toHaveLength(4);
    clearSent();
    expect(items()).toEqual([]);
  });
  it("is still there after the page is opened again, for that person only", async () => {
    await sendOrKeep(fee());
    openOutbox(8);
    expect(items()).toEqual([]);
    await sendWaiting();
    expect(calls).toHaveLength(3);
    openOutbox(7);
    expect(items()).toHaveLength(1);
  });
  it("shows a clear no in the form and does not keep it", async () => {
    replies = [[400]];
    await expect(sendOrKeep(fee())).rejects.toMatchObject({ message: "no 400" });
    expect(items()).toEqual([]);
  });
  it("keeps two payments but only the newest register of a class and day", async () => {
    await sendOrKeep(fee(1));
    await sendOrKeep(fee(2));
    await sendOrKeep(register("old"));
    await sendOrKeep(register("new"));
    expect(items().map((i) => i.body.amount ?? i.body.rows)).toEqual([1, 2, "new"]);
    replies = [[200, { updatedAt: "x" }]];
    await sendOrKeep(register("newest"));
    expect(items().map((i) => i.kind)).toEqual(["fee", "fee"]);
  });
  it("asks for help when the school says no, and lets the person decide", async () => {
    await sendOrKeep(register("mine"));
    replies = [[409, { details: { reason: "CHANGED" } }]];
    expect((await sendWaiting()).problems).toHaveLength(1);
    const [stuck] = items();
    expect(stuck).toMatchObject({ state: "problem", changed: true, problem: "no 409" });
    await sendWaiting();
    expect(calls).toHaveLength(4);
    replaceTheirs(stuck!.key);
    expect(items()[0]!.key).not.toBe(stuck!.key);
    replies = [[200, {}]];
    await sendWaiting();
    expect(calls[4]!.body).toEqual({ rows: "mine" });
    expect(items()).toEqual([]);
  });
  it("stops the round while there is no connection, and moves past an item the school refuses", async () => {
    await sendOrKeep(fee(1));
    await sendOrKeep(fee(2));
    calls = [];
    await sendWaiting();
    expect(calls.map((c) => c.body.amount)).toEqual([1, 1, 1]);
    replies = [[404], [201, {}]];
    const round = await sendWaiting();
    expect([round.problems.length, round.sent.length]).toEqual([1, 1]);
    const bad = items().find((i) => i.state === "problem")!;
    tryAgain(bad.key);
    expect(items().find((i) => i.key === bad.key)!.state).toBe("waiting");
    removeItem(bad.key);
    expect(unsent(items())).toEqual([]);
  });
  it("says so when the device has no room", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error("full"); } });
    await expect(sendOrKeep(fee())).rejects.toMatchObject({ message: expect.stringContaining("no room") });
  });
});
