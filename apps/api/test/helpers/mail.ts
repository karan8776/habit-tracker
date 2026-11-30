import { type EmailMessage, Mailer } from '../../src/common/mail/mailer.js';

/** Keeps every email in memory instead of sending it. Override `Mailer` with it in a test app. */
export class RecordingMailer extends Mailer {
  readonly sent: EmailMessage[] = [];
  /** Make the next `send` fail, to test that a mail error never reaches the caller. */
  failNext = false;

  send(message: EmailMessage): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('mail provider down'));
    }
    this.sent.push(message);
    return Promise.resolve();
  }

  to(email: string): EmailMessage[] {
    return this.sent.filter((message) => message.to.toLowerCase() === email.toLowerCase());
  }

  /** The token in the most recent reset link sent to this address. */
  lastResetToken(email: string): string {
    const message = this.to(email).at(-1);
    const token = message && /[?&]token=([\w-]+)/.exec(message.text)?.[1];
    if (!token) throw new Error(`No reset link was sent to ${email}`);
    return token;
  }
}
