import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../../common/AppError";
import { config } from "../../config";

export type RazorpayKeys = { keyId: string; keySecret: string };

/** Razorpay counts in paise. */
export const toPaise = (rupees: number) => Math.round(rupees * 100);

async function call<T>(keys: RazorpayKeys, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${config.razorpay.apiUrl}${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AppError("Razorpay could not be reached. Try again in a minute.", 502);
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (res.status === 401) throw new AppError("Razorpay did not accept the key. Check the key ID and secret.", 400);
  if (!res.ok) throw new AppError(`Razorpay: ${json.error?.description ?? "the request was refused"}`, 502);
  return json;
}

export type RazorpayPayment = { id: string; order_id: string | null; amount: number; currency: string; status: string };

export const razorpay = {
  checkKeys: (keys: RazorpayKeys) => call(keys, "GET", "/payments?count=1"),
  createOrder: (keys: RazorpayKeys, input: { amount: number; receipt: string; notes: Record<string, string> }) =>
    call<{ id: string }>(keys, "POST", "/orders", { amount: toPaise(input.amount), currency: "INR", receipt: input.receipt, notes: input.notes }),
  getPayment: (keys: RazorpayKeys, id: string) => call<RazorpayPayment>(keys, "GET", `/payments/${encodeURIComponent(id)}`),
  capture: (keys: RazorpayKeys, id: string, paise: number) =>
    call<RazorpayPayment>(keys, "POST", `/payments/${encodeURIComponent(id)}/capture`, { amount: paise, currency: "INR" }),
  createPaymentLink: (keys: RazorpayKeys, body: Record<string, unknown>) => call<{ id: string; short_url: string }>(keys, "POST", "/payment_links", body),
  cancelPaymentLink: (keys: RazorpayKeys, id: string) => call(keys, "POST", `/payment_links/${encodeURIComponent(id)}/cancel`),
};

/** True when `signature` is the HMAC-SHA256 of `payload` made with `secret`. */
export function signatureMatches(payload: string | Buffer, signature: unknown, secret: string): boolean {
  if (typeof signature !== "string" || !secret) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
