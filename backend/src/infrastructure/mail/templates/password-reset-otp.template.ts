import { config } from "../../../config";
import type { MailMessage } from "../mail.types";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type PasswordResetOtpInput = {
  to: string;
  otp: string;
  ttlMinutes: number;
  /** Used in the greeting when the account has a name on file. */
  recipientName?: string | null;
};

/**
 * Tables and inline styles only: Gmail and Outlook strip <style> blocks and most
 * modern CSS, so the layout has to hold up without them.
 */
export function passwordResetOtpMail(input: PasswordResetOtpInput): MailMessage {
  const brand = escapeHtml(config.mail.brandName);
  const otp = escapeHtml(input.otp);
  const greeting = input.recipientName ? `Hi ${escapeHtml(input.recipientName)},` : "Hi,";

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f5f7;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">
            <tr>
              <td style="padding:24px 32px 0 32px;">
                <p style="margin:0;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:#6b7280;">${brand}</p>
                <h1 style="margin:8px 0 0 0;font-size:22px;font-weight:600;color:#111827;">Reset your password</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px;font-size:14px;line-height:22px;color:#374151;">
                <p style="margin:16px 0 0 0;">${greeting}</p>
                <p style="margin:12px 0 0 0;">
                  Enter this verification code to set a new password. It expires in
                  <strong>${input.ttlMinutes} minutes</strong> and works only once.
                </p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px 32px;">
                <div style="display:inline-block;padding:14px 28px;background:#111827;border-radius:10px;font-size:30px;font-weight:700;letter-spacing:8px;color:#ffffff;">${otp}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 24px 32px;font-size:13px;line-height:21px;color:#6b7280;">
                <p style="margin:0;">
                  Didn't request this? Ignore this email — your password stays unchanged.
                  Never share this code with anyone, including ${brand} staff.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;border-radius:0 0 12px 12px;font-size:12px;color:#9ca3af;">
                Sent by ${brand}. Automated message — replies are not monitored.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${config.mail.brandName} — reset your password`,
    "",
    input.recipientName ? `Hi ${input.recipientName},` : "Hi,",
    "",
    `Your verification code is: ${input.otp}`,
    `It expires in ${input.ttlMinutes} minutes and works only once.`,
    "",
    "If you did not request a password reset, ignore this email.",
    "Never share this code with anyone.",
  ].join("\n");

  return {
    to: input.to,
    subject: `${config.mail.brandName} password reset code: ${input.otp}`,
    html,
    text,
    tags: { category: "password_reset" },
  };
}
