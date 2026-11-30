import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../config/env.js';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';
import type { PasswordResetService } from './password-reset.service.js';

function setup(refresh: () => Promise<never>) {
  const auth = { refresh: vi.fn(refresh) };
  const config = { get: vi.fn().mockReturnValue(false) };
  const controller = new AuthController(
    auth as unknown as AuthService,
    {} as unknown as PasswordResetService,
    config as unknown as ConfigService<Env, true>,
  );
  const res = { clearCookie: vi.fn(), cookie: vi.fn() };
  const req = { cookies: { refresh_token: 'whatever' }, headers: {} };
  return {
    refresh: () => controller.refresh(req as unknown as Request, res as unknown as Response),
    res,
  };
}

describe('AuthController.refresh', () => {
  it('clears the cookie when the session is over', async () => {
    const { refresh, res } = setup(() => Promise.reject(new UnauthorizedException()));
    await expect(refresh()).rejects.toBeInstanceOf(UnauthorizedException);
    expect(res.clearCookie).toHaveBeenCalledWith(
      'refresh_token',
      expect.objectContaining({ path: '/api/v1/auth', httpOnly: true }),
    );
  });

  it('keeps the cookie on a server error, so a database blip never logs a device out', async () => {
    const { refresh, res } = setup(() => Promise.reject(new Error('connection refused')));
    await expect(refresh()).rejects.toThrow('connection refused');
    expect(res.clearCookie).not.toHaveBeenCalled();
  });
});
