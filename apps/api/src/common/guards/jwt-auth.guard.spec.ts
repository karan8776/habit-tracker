import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { AccessTokenService } from '../../modules/auth/access-token.service.js';
import type { SessionsRepository } from '../../modules/auth/sessions.repository.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

const USER = { id: '6f0b8a4e-0d1c-4f8e-9a37-2f1c5d7e8a90', sessionId: 'session-1' };

function setup({ isPublic = false, sessionActive = true } = {}) {
  const reflector = new Reflector();
  vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) =>
    key === IS_PUBLIC_KEY ? isPublic : undefined,
  );
  const accessTokens = { verify: vi.fn().mockResolvedValue(USER) };
  const sessions = { isActive: vi.fn().mockResolvedValue(sessionActive) };
  const guard = new JwtAuthGuard(
    reflector,
    accessTokens as unknown as AccessTokenService,
    sessions as unknown as SessionsRepository,
  );
  return { guard, accessTokens, sessions };
}

function contextWith(headers: Record<string, string>) {
  const request: { headers: Record<string, string>; user?: unknown } = { headers };
  const context = {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

const errorCode = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(UnauthorizedException);
  return ((error as UnauthorizedException).getResponse() as { code: string }).code;
};

describe('JwtAuthGuard', () => {
  it('lets @Public() routes through without a token', async () => {
    const { guard, accessTokens } = setup({ isPublic: true });
    await expect(guard.canActivate(contextWith({}).context)).resolves.toBe(true);
    expect(accessTokens.verify).not.toHaveBeenCalled();
  });

  it('refuses requests without a bearer token', async () => {
    const { guard } = setup();
    expect(await errorCode(guard.canActivate(contextWith({}).context))).toBe('UNAUTHENTICATED');
    expect(
      await errorCode(guard.canActivate(contextWith({ authorization: 'Basic abc' }).context)),
    ).toBe('UNAUTHENTICATED');
  });

  it('sets the current user when the token and its session are valid', async () => {
    const { guard, accessTokens, sessions } = setup();
    const { context, request } = contextWith({ authorization: 'Bearer good.token' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(accessTokens.verify).toHaveBeenCalledWith('good.token');
    expect(sessions.isActive).toHaveBeenCalledWith(USER.sessionId, USER.id, expect.any(Date));
    expect(request.user).toEqual(USER);
  });

  it('refuses a valid token whose device was signed out', async () => {
    const { guard } = setup({ sessionActive: false });
    const { context, request } = contextWith({ authorization: 'Bearer good.token' });
    expect(await errorCode(guard.canActivate(context))).toBe('UNAUTHENTICATED');
    expect(request.user).toBeUndefined();
  });

  it('passes on the token error (e.g. TOKEN_EXPIRED) from verification', async () => {
    const { guard, accessTokens, sessions } = setup();
    accessTokens.verify.mockRejectedValue(
      new UnauthorizedException({ code: 'TOKEN_EXPIRED', message: 'expired' }),
    );
    expect(
      await errorCode(guard.canActivate(contextWith({ authorization: 'Bearer old' }).context)),
    ).toBe('TOKEN_EXPIRED');
    expect(sessions.isActive).not.toHaveBeenCalled();
  });
});
