import type { EmailMessage } from '../../common/mail/mailer.js';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function passwordResetEmail(input: {
  to: string;
  name: string | null;
  link: string;
  ttlMinutes: number;
}): EmailMessage {
  const greeting = input.name ? `Hi ${input.name},` : 'Hi,';
  const lifetime =
    input.ttlMinutes % 60 === 0 && input.ttlMinutes >= 60
      ? `${input.ttlMinutes / 60} hour${input.ttlMinutes === 60 ? '' : 's'}`
      : `${input.ttlMinutes} minutes`;
  const text = [
    greeting,
    '',
    'Someone asked to reset the password of your Habit Tracker account.',
    `Open this link to choose a new password (it works once, for ${lifetime}):`,
    '',
    input.link,
    '',
    'If that was not you, you can ignore this email: your password stays as it is.',
  ].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p>
<p>Someone asked to reset the password of your Habit Tracker account.</p>
<p><a href="${escapeHtml(input.link)}">Choose a new password</a><br>
This link works once, for ${lifetime}.</p>
<p>If that was not you, you can ignore this email: your password stays as it is.</p>`;
  return { to: input.to, subject: 'Reset your Habit Tracker password', text, html };
}
