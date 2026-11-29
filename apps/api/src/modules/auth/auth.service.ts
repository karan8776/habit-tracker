import { randomUUID } from 'node:crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type AuthResponse,
  type ChangePasswordRequest,
  ErrorCode,
  type LoginRequest,
  type RegisterRequest,
  type SessionListResponse,
} from '@habit/shared';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { incorrectPassword, invalidCredentials, sessionEnded } from '../../common/auth/errors.js';
import { PasswordHasher } from '../../common/crypto/password-hasher.js';
import type { Env } from '../../config/env.js';
import type { User } from '../../generated/prisma/client.js';
import { toUserResponse } from '../users/users.mapper.js';
import { UsersRepository } from '../users/users.repository.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import { emailTaken } from '../users/users.service.js';
import { AccessTokenService } from './access-token.service.js';
import {
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
  parseRefreshToken,
  sameHash,
} from './refresh-token.js';
import { SessionsRepository } from './sessions.repository.js';

/**
 * After a refresh token is rotated, the previous one still works for this long, but only to get
 * an access token (it is not rotated again). This covers two tabs of the same browser refreshing
 * at the same moment with the same cookie. Any older token counts as stolen.
 */
export const REFRESH_REUSE_GRACE_MS = 30_000;

/** Revoked and expired sessions are kept this long (for the record), then deleted at login. */
const ENDED_SESSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Where a login comes from, for the Devices list. */
export interface ClientInfo {
  deviceName?: string;
  userAgent?: string;
}

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

/** An auth response, plus the refresh token to set as a cookie (absent when it didn't change). */
export interface IssuedSession {
  body: AuthResponse;
  refresh?: IssuedRefreshToken;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly hasher: PasswordHasher,
    private readonly accessTokens: AccessTokenService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Creates the account, its settings and this device's session. */
  async register(input: RegisterRequest, client: ClientInfo): Promise<IssuedSession> {
    const passwordHash = await this.hasher.hash(input.password);
    const draft = this.draftSession(client);
    try {
      const { user, session } = await this.users.createAccount({
        email: input.email,
        passwordHash,
        name: input.name,
        timezone: input.timezone,
        firstSession: draft.row,
      });
      return this.issue(user, session.id, draft.refresh);
    } catch (error) {
      if (isUniqueViolation(error)) throw emailTaken();
      throw error;
    }
  }

  async login(input: LoginRequest, client: ClientInfo): Promise<IssuedSession> {
    const user = await this.users.findByEmail(input.email);
    const valid = user
      ? await this.hasher.verify(user.passwordHash, input.password)
      : await this.hasher.verifyAgainstDummy(input.password);
    if (!user || !valid) throw invalidCredentials();

    if (this.hasher.needsRehash(user.passwordHash)) {
      await this.users.updatePasswordHash(user.id, await this.hasher.hash(input.password));
    }

    const now = new Date();
    await this.sessions.deleteEnded(user.id, new Date(now.getTime() - ENDED_SESSION_RETENTION_MS));
    const draft = this.draftSession(client, now);
    await this.sessions.create({ ...draft.row, userId: user.id });
    return this.issue(user, draft.row.id, draft.refresh);
  }

  /**
   * Rotates the refresh token and issues a new access token.
   * Presenting a token that was already rotated (outside the short grace window) revokes the
   * whole session: either the device or a thief is using a stolen copy, and we can't tell which.
   */
  async refresh(rawToken: string | undefined): Promise<IssuedSession> {
    const parsed = parseRefreshToken(rawToken);
    if (!parsed) throw sessionEnded();

    const now = new Date();
    const session = await this.sessions.findById(parsed.sessionId);
    if (!session || session.revokedAt || session.expiresAt <= now) throw sessionEnded();

    const user = await this.users.findById(session.userId);
    if (!user) throw sessionEnded();

    const presentedHash = hashRefreshSecret(parsed.secret);

    if (sameHash(presentedHash, session.refreshTokenHash)) {
      const secret = generateRefreshSecret();
      const expiresAt = this.refreshExpiry(now);
      const rotated = await this.sessions.rotate(session.id, {
        fromHash: presentedHash,
        toHash: hashRefreshSecret(secret),
        now,
        expiresAt,
      });
      if (rotated) {
        return this.issue(user, session.id, {
          token: formatRefreshToken(session.id, secret),
          expiresAt,
        });
      }
      // A concurrent refresh with the same token rotated it first: it now counts as the previous one.
      const latest = await this.sessions.findById(session.id);
      if (latest && !latest.revokedAt && this.withinGrace(presentedHash, latest, now)) {
        return this.issue(user, session.id);
      }
      throw sessionEnded();
    }

    if (this.withinGrace(presentedHash, session, now)) {
      await this.sessions.touch(session.id, now);
      return this.issue(user, session.id);
    }

    await this.sessions.revoke(session.id, now);
    this.logger.warn(
      { sessionId: session.id, userId: session.userId },
      'Refresh token reuse detected: session revoked',
    );
    throw sessionEnded();
  }

  /** Ends the session named in the refresh cookie. Safe to call with a missing or bad cookie. */
  async logout(rawToken: string | undefined): Promise<void> {
    const parsed = parseRefreshToken(rawToken);
    if (parsed) await this.sessions.revoke(parsed.sessionId, new Date());
  }

  /** Changes the password and signs out every other device. */
  async changePassword(caller: AuthUser, input: ChangePasswordRequest): Promise<void> {
    const user = await this.users.findById(caller.id);
    if (!user) throw sessionEnded();
    if (!(await this.hasher.verify(user.passwordHash, input.currentPassword))) {
      throw incorrectPassword('currentPassword');
    }
    await this.users.updatePasswordHash(user.id, await this.hasher.hash(input.newPassword));
    await this.sessions.revokeAllExcept(user.id, caller.sessionId, new Date());
  }

  async listSessions(caller: AuthUser): Promise<SessionListResponse> {
    const sessions = await this.sessions.listActive(caller.id, new Date());
    return {
      items: sessions.map((session) => ({
        id: session.id,
        deviceName: session.deviceName,
        createdAt: session.createdAt.toISOString(),
        lastUsedAt: session.lastUsedAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        current: session.id === caller.sessionId,
      })),
    };
  }

  /** Signs out one of the caller's devices. 404 for an unknown id or another user's session. */
  async revokeSession(caller: AuthUser, sessionId: string): Promise<void> {
    if (!(await this.sessions.revokeForUser(sessionId, caller.id, new Date()))) {
      throw new NotFoundException({ code: ErrorCode.NotFound, message: 'Device not found.' });
    }
  }

  /** "Sign out all other devices". */
  async revokeOtherSessions(caller: AuthUser): Promise<void> {
    await this.sessions.revokeAllExcept(caller.id, caller.sessionId, new Date());
  }

  private async issue(
    user: User,
    sessionId: string,
    refresh?: IssuedRefreshToken,
  ): Promise<IssuedSession> {
    const accessToken = await this.accessTokens.sign({ id: user.id, sessionId });
    return {
      body: { accessToken, expiresIn: this.accessTokens.ttlSeconds, user: toUserResponse(user) },
      ...(refresh && { refresh }),
    };
  }

  private draftSession(client: ClientInfo, now = new Date()) {
    const id = randomUUID();
    const secret = generateRefreshSecret();
    const expiresAt = this.refreshExpiry(now);
    return {
      row: {
        id,
        refreshTokenHash: hashRefreshSecret(secret),
        ...(client.deviceName && { deviceName: client.deviceName }),
        ...(client.userAgent && { userAgent: client.userAgent }),
        expiresAt,
      },
      refresh: { token: formatRefreshToken(id, secret), expiresAt },
    };
  }

  private refreshExpiry(now: Date): Date {
    return new Date(
      now.getTime() + this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * DAY_MS,
    );
  }

  private withinGrace(
    presentedHash: string,
    session: { previousTokenHash: string | null; rotatedAt: Date | null },
    now: Date,
  ): boolean {
    return (
      sameHash(presentedHash, session.previousTokenHash) &&
      session.rotatedAt !== null &&
      now.getTime() - session.rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS
    );
  }
}
