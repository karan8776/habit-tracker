export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Sends transactional email. An abstract class (not an interface), so it can be a Nest injection
 * token. `LogMailer` is used in development and tests, `ResendMailer` in production.
 */
export abstract class Mailer {
  /** Rejects when the provider refuses the message. Callers decide whether that matters. */
  abstract send(message: EmailMessage): Promise<void>;
}
