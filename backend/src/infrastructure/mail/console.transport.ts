import type { MailMessage, MailResult, MailTransport } from "./mail.types";

/**
 * Used when `RESEND_API_KEY` is unset. Nothing leaves the process: the message —
 * OTP included — is printed, so the whole reset flow is testable locally without
 * a mail account.
 */
export class ConsoleTransport implements MailTransport {
  readonly name = "console";

  async send(message: MailMessage): Promise<MailResult> {
    const to = Array.isArray(message.to) ? message.to.join(", ") : message.to;
    const body =
      message.text ?? message.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    console.log(
      [
        "",
        "--- email (console transport: RESEND_API_KEY not set) ---",
        `to:      ${to}`,
        `subject: ${message.subject}`,
        body,
        "---------------------------------------------------------",
        "",
      ].join("\n"),
    );
    return { id: null, transport: this.name, delivered: false };
  }
}
