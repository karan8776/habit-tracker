import { Injectable } from '@nestjs/common';
import { type EmailMessage, Mailer } from './mailer.js';

const TIMEOUT_MS = 10_000;

/** Sends through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
@Injectable()
export class ResendMailer extends Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly url = 'https://api.resend.com/emails',
  ) {
    super();
  }

  async send(message: EmailMessage): Promise<void> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html && { html: message.html }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      // The body names the problem (e.g. an unverified domain). It never holds the message.
      throw new Error(`Resend refused the email (${response.status}): ${await response.text()}`);
    }
  }
}
