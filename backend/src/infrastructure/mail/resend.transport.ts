import { AppError } from "../../common/AppError";
import { config } from "../../config";
import type { MailMessage, MailResult, MailTransport } from "./mail.types";

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;
/** Resend throttles at 2 req/s; two retries absorb a burst of reset requests. */
const MAX_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 400;

type ResendOk = { id?: string };
type ResendErr = { message?: string; name?: string };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 4xx other than throttling means a bad key or payload -- retrying just burns quota. */
const isRetryable = (status: number) => status === 408 || status === 429 || status >= 500;

/**
 * Resend HTTP transport — https://resend.com/docs/api-reference/emails/send-email
 *
 * Uses global fetch (Node 20+) instead of the `resend` SDK so the backend keeps a
 * dependency-free mail path and the timeout / retry policy stays explicit here.
 */
export class ResendTransport implements MailTransport {
  readonly name = "resend";

  constructor(private readonly apiKey: string) {}

  async send(message: MailMessage): Promise<MailResult> {
    const replyTo = message.replyTo ?? config.mail.replyTo;
    const payload = {
      from: message.from ?? config.mail.from,
      to: Array.isArray(message.to) ? message.to : [message.to],
      subject: message.subject,
      html: message.html,
      ...(message.text ? { text: message.text } : {}),
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(message.tags
        ? { tags: Object.entries(message.tags).map(([name, value]) => ({ name, value })) }
        : {}),
    };

    let lastError = "mail provider unavailable";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        const response = await fetch(ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });

        if (response.ok) {
          const body = (await response.json().catch(() => ({}))) as ResendOk;
          return { id: body.id ?? null, transport: this.name, delivered: true };
        }

        const body = (await response.json().catch(() => ({}))) as ResendErr;
        lastError = body.message ?? `Resend responded ${response.status}`;
        if (!isRetryable(response.status)) break;
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }

      if (attempt < MAX_ATTEMPTS) await sleep(RETRY_BASE_DELAY_MS * attempt);
    }

    throw new AppError(`Could not send email: ${lastError}`, 502);
  }
}
