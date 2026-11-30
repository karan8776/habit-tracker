import { Injectable, Logger } from '@nestjs/common';
import { type EmailMessage, Mailer } from './mailer.js';

/**
 * Writes emails to the log instead of sending them, so `pnpm dev` works without an email account.
 * In production the body is left out (it holds secret links); set RESEND_API_KEY to send for real.
 */
@Injectable()
export class LogMailer extends Mailer {
  private readonly logger = new Logger('Mailer');

  constructor(private readonly includeBody: boolean) {
    super();
  }

  send(message: EmailMessage): Promise<void> {
    if (this.includeBody) {
      this.logger.log(`Email to ${message.to}: ${message.subject}\n${message.text}`);
    } else {
      this.logger.warn(
        `Email "${message.subject}" was not sent: no email provider is configured (set RESEND_API_KEY).`,
      );
    }
    return Promise.resolve();
  }
}
