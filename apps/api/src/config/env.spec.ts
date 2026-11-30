import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

const DATABASE_URL = 'postgresql://habit:habit@localhost:5432/habit_tracker';

describe('validateEnv', () => {
  it('applies safe defaults for development', () => {
    const env = validateEnv({ DATABASE_URL });
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      CORS_ORIGINS: ['http://localhost:5173'],
      LOG_LEVEL: 'info',
      ENABLE_SWAGGER: true,
      APP_VERSION: 'dev',
    });
  });

  it('parses numbers, lists and booleans from strings', () => {
    const env = validateEnv({
      DATABASE_URL,
      PORT: '8080',
      CORS_ORIGINS: 'https://app.example.com, https://staging.example.com',
      ENABLE_SWAGGER: 'false',
    });
    expect(env.PORT).toBe(8080);
    expect(env.CORS_ORIGINS).toEqual(['https://app.example.com', 'https://staging.example.com']);
    expect(env.ENABLE_SWAGGER).toBe(false);
  });

  it('turns Swagger off in production unless asked for', () => {
    const production = { DATABASE_URL, NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32) };
    expect(validateEnv(production).ENABLE_SWAGGER).toBe(false);
    expect(validateEnv({ ...production, ENABLE_SWAGGER: 'true' }).ENABLE_SWAGGER).toBe(true);
  });

  it('has safe auth and rate-limit defaults', () => {
    expect(validateEnv({ DATABASE_URL })).toMatchObject({
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
      COOKIE_SECURE: false,
      TRUST_PROXY: false,
      RATE_LIMIT_PER_MINUTE: 300,
      RATE_LIMIT_AUTH_PER_MINUTE: 10,
    });
    expect(validateEnv({ DATABASE_URL }).JWT_SECRET.length).toBeGreaterThanOrEqual(32);
  });

  it('requires a strong JWT secret in production, and secure cookies by default', () => {
    expect(() => validateEnv({ DATABASE_URL, NODE_ENV: 'production' })).toThrow(
      /JWT_SECRET is required in production/,
    );
    expect(() => validateEnv({ DATABASE_URL, JWT_SECRET: 'short' })).toThrow(/at least 32/);

    const secret = 'x'.repeat(48);
    const env = validateEnv({ DATABASE_URL, NODE_ENV: 'production', JWT_SECRET: secret });
    expect(env).toMatchObject({ JWT_SECRET: secret, COOKIE_SECURE: true });
  });

  it('parses the trust-proxy setting', () => {
    const trust = (TRUST_PROXY: string) => validateEnv({ DATABASE_URL, TRUST_PROXY }).TRUST_PROXY;
    expect(trust('true')).toBe(true);
    expect(trust('false')).toBe(false);
    expect(trust('2')).toBe(2);
    expect(trust('loopback')).toBe('loopback');
  });

  it('fails fast with a readable message', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL is required/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://x' })).toThrow(/postgresql:\/\//);
    expect(() => validateEnv({ DATABASE_URL, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => validateEnv({ DATABASE_URL, CORS_ORIGINS: 'not a url' })).toThrow(/CORS_ORIGINS/);
  });

  it('derives the app URL and the email provider', () => {
    expect(validateEnv({ DATABASE_URL })).toMatchObject({
      APP_URL: 'http://localhost:5173',
      EMAIL_PROVIDER: 'log',
      PASSWORD_RESET_TTL_MINUTES: 60,
    });
    const env = validateEnv({
      DATABASE_URL,
      CORS_ORIGINS: 'https://app.example.com/, https://other.example.com',
      RESEND_API_KEY: 're_test',
    });
    expect(env).toMatchObject({ APP_URL: 'https://app.example.com', EMAIL_PROVIDER: 'resend' });
    expect(validateEnv({ DATABASE_URL, APP_URL: 'https://x.test/' }).APP_URL).toBe(
      'https://x.test',
    );
  });

  it('needs an API key to send email through Resend', () => {
    expect(() => validateEnv({ DATABASE_URL, EMAIL_PROVIDER: 'resend' })).toThrow(/RESEND_API_KEY/);
  });
});
