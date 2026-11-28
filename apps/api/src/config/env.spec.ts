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
    expect(validateEnv({ DATABASE_URL, NODE_ENV: 'production' }).ENABLE_SWAGGER).toBe(false);
    expect(
      validateEnv({ DATABASE_URL, NODE_ENV: 'production', ENABLE_SWAGGER: 'true' }).ENABLE_SWAGGER,
    ).toBe(true);
  });

  it('fails fast with a readable message', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL is required/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://x' })).toThrow(/postgresql:\/\//);
    expect(() => validateEnv({ DATABASE_URL, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => validateEnv({ DATABASE_URL, CORS_ORIGINS: 'not a url' })).toThrow(/CORS_ORIGINS/);
  });
});
