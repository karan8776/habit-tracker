import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, type ForgotPasswordRequest, type ResetPasswordRequest } from '@habit/shared';
import { PasswordHasher } from '../../common/crypto/password-hasher.js';
import { Mailer } from '../../common/mail/mailer.js';
import type { Env } from '../../config/env.js';
import { UsersRepository } from '../users/users.repository.js';
import { PasswordResetRepository } from './password-reset.repository.js';
import { passwordResetEmail } from './password-reset.email.js';

/** One link per account per minute, so the form can't be used to flood someone's inbox. */
export const RESET_REQUEST_COOLDOWN_MS = 60_000;

export const hashResetToken = (token: string) =>
  createHash('sha256').update(token).digest('base64url');

export const invalidResetToken = () =>
  new BadRequestException({
    code: ErrorCode.InvalidResetToken,
    message: 'This reset link is invalid or has expired. Ask for a new one.',
  });

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly resets: PasswordResetRepository,
    private readonly hasher: PasswordHasher,
    private readonly mailer: Mailer,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Emails a reset link if the address has an account. Returns the same way either way, so the
   * response never says which emails are registered. The email is sent in the background, so the
   * response time doesn't give it away either.
   */
  async requestReset(input: ForgotPasswordRequest): Promise<void> {
    const user = await this.users.findByEmail(input.email);
    if (!user) return;

    const now = new Date();
    const last = await this.resets.latestCreatedAt(user.id);
    if (last && now.getTime() - last.getTime() < RESET_REQUEST_COOLDOWN_MS) return;

    const token = randomBytes(32).toString('base64url');
    const ttlMinutes = this.config.get('PASSWORD_RESET_TTL_MINUTES', { infer: true });
    await this.resets.replaceForUser(
      user.id,
      hashResetToken(token),
      new Date(now.getTime() + ttlMinutes * 60_000),
    );

    const link = `${this.config.get('APP_URL', { infer: true })}/reset-password?token=${token}`;
    this.mailer
      .send(passwordResetEmail({ to: user.email, name: user.name, link, ttlMinutes }))
      .catch((error: unknown) => {
        this.logger.error(
          `Could not send a password-reset email: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  }

  /** Sets the new password, spends the link and signs out every device. */
  async reset(input: ResetPasswordRequest): Promise<void> {
    const passwordHash = await this.hasher.hash(input.newPassword);
    if (!(await this.resets.complete(hashResetToken(input.token), passwordHash, new Date()))) {
      throw invalidResetToken();
    }
  }
}
