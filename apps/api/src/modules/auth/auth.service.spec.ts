import { ConflictException, Logger, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../config/env.js';
import { Prisma, type Session, type User } from '../../generated/prisma/client.js';
import type { UsersRepository } from '../users/users.repository.js';
import type { AccessTokenService } from './access-token.service.js';
import { AuthService, REFRESH_REUSE_GRACE_MS } from './auth.service.js';
import { formatRefreshToken, generateRefreshSecret, hashRefreshSecret } from './refresh-token.js';
import type { SessionsRepository } from './sessions.repository.js';

const NOW = new Date('2026-11-28T12:00:00.000Z');
const SESSION_ID = '0b9c8f4e-6a0d-4b5e-9a37-2f1c5d7e8a90';

const user: User = {
  id: '01a222d2-ac0b-7206-8e57-e75ae721b9ab',
  email: 'karan@example.com',
  passwordHash: '$argon2id$stored',
  name: 'Karan',
  emailVerifiedAt: null,
  createdAt: new Date('2026-11-01T00:00:00Z'),
  updatedAt: new Date('2026-11-01T00:00:00Z'),
};

function sessionWith(overrides: Partial<Session> = {}): Session {
  return {
    id: SESSION_ID,
    userId: user.id,
    refreshTokenHash: 'current-hash',
    previousTokenHash: null,
    rotatedAt: null,
    deviceName: 'Chrome on Android',
    userAgent: null,
    createdAt: new Date('2026-11-01T00:00:00Z'),
    lastUsedAt: new Date('2026-11-27T00:00:00Z'),
    expiresAt: new Date('2026-12-28T00:00:00Z'),
    revokedAt: null,
    ...overrides,
  };
}

function setup() {
  const users = {
    findById: vi.fn().mockResolvedValue(user),
    findByEmail: vi.fn().mockResolvedValue(user),
    createAccount: vi.fn(),
    updatePasswordHash: vi.fn(),
  };
  const sessions = {
    create: vi.fn(),
    findById: vi.fn(),
    rotate: vi.fn().mockResolvedValue(true),
    touch: vi.fn(),
    revoke: vi.fn(),
    revokeAllExcept: vi.fn(),
    deleteEnded: vi.fn(),
  };
  const hasher = {
    hash: vi.fn().mockResolvedValue('$argon2id$new'),
    verify: vi.fn().mockResolvedValue(true),
    verifyAgainstDummy: vi.fn().mockResolvedValue(false),
    needsRehash: vi.fn().mockReturnValue(false),
  };
  const accessTokens = { sign: vi.fn().mockResolvedValue('access.jwt'), ttlSeconds: 900 };
  const config = { get: vi.fn().mockReturnValue(30) }; // REFRESH_TOKEN_TTL_DAYS

  const service = new AuthService(
    users as unknown as UsersRepository,
    sessions as unknown as SessionsRepository,
    hasher,
    accessTokens as unknown as AccessTokenService,
    config as unknown as ConfigService<Env, true>,
  );
  return { service, users, sessions, hasher };
}

/** A refresh token for SESSION_ID, and the hash the database would hold for it. */
function tokenPair() {
  const secret = generateRefreshSecret();
  return { token: formatRefreshToken(SESSION_ID, secret), hash: hashRefreshSecret(secret) };
}

const rejectsWithCode = async (promise: Promise<unknown>, type: unknown, code: string) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(type);
  expect(((error as UnauthorizedException).getResponse() as { code: string }).code).toBe(code);
};

describe('AuthService', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('refresh', () => {
    it('rotates the token, slides the expiry and returns a new access token', async () => {
      const { service, sessions } = setup();
      const presented = tokenPair();
      sessions.findById.mockResolvedValue(sessionWith({ refreshTokenHash: presented.hash }));

      const issued = await service.refresh(presented.token);

      expect(issued.body).toEqual({
        accessToken: 'access.jwt',
        expiresIn: 900,
        user: expect.objectContaining({ id: user.id }) as unknown,
      });
      expect(issued.refresh?.token).toMatch(new RegExp(`^${SESSION_ID}\\.`));
      expect(issued.refresh?.token).not.toBe(presented.token);
      expect(issued.refresh?.expiresAt).toEqual(new Date('2026-12-28T12:00:00.000Z'));
      expect(sessions.rotate).toHaveBeenCalledWith(SESSION_ID, {
        fromHash: presented.hash,
        toHash: expect.any(String) as unknown,
        now: NOW,
        expiresAt: issued.refresh?.expiresAt,
      });
    });

    it('accepts the previous token within the grace window, without rotating again', async () => {
      const { service, sessions } = setup();
      const previous = tokenPair();
      sessions.findById.mockResolvedValue(
        sessionWith({
          previousTokenHash: previous.hash,
          rotatedAt: new Date(NOW.getTime() - REFRESH_REUSE_GRACE_MS + 1000),
        }),
      );

      const issued = await service.refresh(previous.token);

      expect(issued.body.accessToken).toBe('access.jwt');
      expect(issued.refresh).toBeUndefined();
      expect(sessions.rotate).not.toHaveBeenCalled();
      expect(sessions.revoke).not.toHaveBeenCalled();
    });

    it('revokes the session when an old token is reused after the grace window', async () => {
      const { service, sessions } = setup();
      const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const previous = tokenPair();
      sessions.findById.mockResolvedValue(
        sessionWith({
          previousTokenHash: previous.hash,
          rotatedAt: new Date(NOW.getTime() - REFRESH_REUSE_GRACE_MS - 1000),
        }),
      );

      await rejectsWithCode(
        service.refresh(previous.token),
        UnauthorizedException,
        'UNAUTHENTICATED',
      );
      expect(sessions.revoke).toHaveBeenCalledWith(SESSION_ID, NOW);
      expect(warn).toHaveBeenCalledWith(
        { sessionId: SESSION_ID, userId: user.id },
        'Refresh token reuse detected: session revoked',
      );
    });

    it('revokes the session for a token older than the previous one', async () => {
      const { service, sessions } = setup();
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      sessions.findById.mockResolvedValue(
        sessionWith({ previousTokenHash: 'some-other-hash', rotatedAt: NOW }),
      );

      await rejectsWithCode(
        service.refresh(tokenPair().token),
        UnauthorizedException,
        'UNAUTHENTICATED',
      );
      expect(sessions.revoke).toHaveBeenCalledWith(SESSION_ID, NOW);
    });

    it('treats losing a concurrent rotation like the grace case', async () => {
      const { service, sessions } = setup();
      const presented = tokenPair();
      sessions.findById
        .mockResolvedValueOnce(sessionWith({ refreshTokenHash: presented.hash }))
        .mockResolvedValueOnce(
          sessionWith({
            refreshTokenHash: 'winner',
            previousTokenHash: presented.hash,
            rotatedAt: NOW,
          }),
        );
      sessions.rotate.mockResolvedValue(false);

      const issued = await service.refresh(presented.token);
      expect(issued.body.accessToken).toBe('access.jwt');
      expect(issued.refresh).toBeUndefined();
    });

    it.each([
      ['revoked', { revokedAt: new Date('2026-11-27T00:00:00Z') }],
      ['expired', { expiresAt: NOW }],
    ])('refuses a %s session without revoking anything else', async (_, overrides) => {
      const { service, sessions } = setup();
      const presented = tokenPair();
      sessions.findById.mockResolvedValue(
        sessionWith({ refreshTokenHash: presented.hash, ...overrides }),
      );

      await rejectsWithCode(
        service.refresh(presented.token),
        UnauthorizedException,
        'UNAUTHENTICATED',
      );
      expect(sessions.rotate).not.toHaveBeenCalled();
    });

    it('refuses a missing, malformed or unknown token', async () => {
      const { service, sessions } = setup();
      sessions.findById.mockResolvedValue(null);
      for (const token of [undefined, 'garbage', tokenPair().token]) {
        await rejectsWithCode(service.refresh(token), UnauthorizedException, 'UNAUTHENTICATED');
      }
      expect(sessions.revoke).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('gives the same error for an unknown email and a wrong password, after the same work', async () => {
      const { service, users, hasher } = setup();

      users.findByEmail.mockResolvedValueOnce(null);
      await rejectsWithCode(
        service.login({ email: 'ghost@example.com', password: 'x' }, {}),
        UnauthorizedException,
        'INVALID_CREDENTIALS',
      );
      expect(hasher.verifyAgainstDummy).toHaveBeenCalledWith('x');

      hasher.verify.mockResolvedValueOnce(false);
      await rejectsWithCode(
        service.login({ email: user.email, password: 'wrong' }, {}),
        UnauthorizedException,
        'INVALID_CREDENTIALS',
      );
    });

    it('creates a session for the device and upgrades an outdated hash', async () => {
      const { service, sessions, users, hasher } = setup();
      hasher.needsRehash.mockReturnValue(true);

      const issued = await service.login(
        { email: user.email, password: 'right' },
        { deviceName: 'Firefox on Windows', userAgent: 'Mozilla/5.0' },
      );

      expect(sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: user.id,
          deviceName: 'Firefox on Windows',
          userAgent: 'Mozilla/5.0',
          expiresAt: new Date('2026-12-28T12:00:00.000Z'),
        }),
      );
      expect(users.updatePasswordHash).toHaveBeenCalledWith(user.id, '$argon2id$new');
      expect(issued.refresh?.token).toBeDefined();
    });
  });

  describe('register', () => {
    it('reports a taken email as 409 ALREADY_EXISTS', async () => {
      const { service, users } = setup();
      users.createAccount.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await rejectsWithCode(
        service.register({ email: user.email, password: 'long enough password' }, {}),
        ConflictException,
        'ALREADY_EXISTS',
      );
    });
  });

  describe('changePassword', () => {
    it('signs out every other device', async () => {
      const { service, sessions, users } = setup();
      await service.changePassword(
        { id: user.id, sessionId: SESSION_ID },
        { currentPassword: 'right', newPassword: 'a new long password' },
      );
      expect(users.updatePasswordHash).toHaveBeenCalledWith(user.id, '$argon2id$new');
      expect(sessions.revokeAllExcept).toHaveBeenCalledWith(user.id, SESSION_ID, NOW);
    });
  });
});
