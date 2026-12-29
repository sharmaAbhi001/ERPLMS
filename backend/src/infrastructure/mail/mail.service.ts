import { config } from "../../config";
import { ConsoleTransport } from "./console.transport";
import { ResendTransport } from "./resend.transport";
import type { MailMessage, MailResult, MailTransport } from "./mail.types";

function resolveTransport(): MailTransport {
  if (config.mail.resendApiKey) return new ResendTransport(config.mail.resendApiKey);
  if (!config.isDev) {
    console.warn(
      "[mail] RESEND_API_KEY is unset outside development: OTP emails will only be logged.",
    );
  }
  return new ConsoleTransport();
}

/**
 * The single way anything in this codebase sends mail. Swapping vendors means adding
 * one `MailTransport` and editing `resolveTransport()` — callers never change.
 */
export class MailService {
  private transport: MailTransport = resolveTransport();

  get transportName(): string {
    return this.transport.name;
  }

  /** Throws (502) when the vendor rejects the message. */
  send(message: MailMessage): Promise<MailResult> {
    return this.transport.send(message);
  }

  /**
   * For flows that must not leak whether an address exists and must not fail the
   * request when the vendor is down. Failures are logged and swallowed.
   */
  async sendSafely(message: MailMessage): Promise<MailResult | null> {
    try {
      return await this.transport.send(message);
    } catch (error) {
      console.error("[mail] send failed:", error instanceof Error ? error.message : error);
      return null;
    }
  }

  /** Test / bootstrap hook: swap the transport at runtime. */
  useTransport(transport: MailTransport) {
    this.transport = transport;
  }
}

export const mailService = new MailService();
