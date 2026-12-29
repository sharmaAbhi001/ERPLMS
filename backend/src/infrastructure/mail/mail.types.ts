/** One outbound transactional message, independent of the vendor that ships it. */
export type MailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  /** Plain-text alternative. Clients that block HTML still show the code. */
  text?: string;
  /** Overrides `MAIL_FROM`; normally left unset. */
  from?: string;
  replyTo?: string | null;
  /** Groups messages in the vendor dashboard (Resend: tags). */
  tags?: Record<string, string>;
};

export type MailResult = {
  /** Vendor message id, when the transport returns one. */
  id: string | null;
  transport: string;
  /** False when the mail was only logged (console transport). */
  delivered: boolean;
};

/** Implement this to add a vendor; nothing above this layer changes. */
export interface MailTransport {
  readonly name: string;
  send(message: MailMessage): Promise<MailResult>;
}
