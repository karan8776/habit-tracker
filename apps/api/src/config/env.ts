import { z } from 'zod';

/** Used outside production when JWT_SECRET is not set, so `pnpm dev` and tests work without setup. */
export const DEVELOPMENT_JWT_SECRET = 'development-only-jwt-secret-never-use-in-production';

const positiveInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

/**
 * Express "trust proxy": how many proxies sit in front of the API, so `req.ip` is the real client
 * (rate limits are per IP). "true" trusts every hop, a number trusts that many, anything else is
 * passed through (e.g. "loopback" or a list of addresses).
 */
const TrustProxySchema = z
  .string()
  .trim()
  .default('false')
  .transform((value): boolean | number | string => {
    if (value === 'true') return true;
    if (value === 'false' || value === '') return false;
    if (/^\d+$/.test(value)) return Number(value);
    return value;
  });

/**
 * Every environment variable the API reads, validated at startup.
 * A missing or invalid value stops the app immediately with a readable message,
 * instead of failing later in a confusing way.
 */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    DATABASE_URL: z
      .string({ error: 'DATABASE_URL is required' })
      .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a postgresql:// connection string'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url({ error: 'CORS_ORIGINS must be a comma-separated list of URLs' }))),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    ENABLE_SWAGGER: z.stringbool().optional(),
    APP_VERSION: z.string().min(1).default('dev'),

    // ---- Auth (docs/02-architecture.md §4.3) ----
    /** Signs access tokens. Required in production: a long random value (e.g. `openssl rand -base64 48`). */
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long').optional(),
    JWT_ACCESS_TTL_SECONDS: positiveInt(60, 24 * 60 * 60).default(15 * 60),
    /** A device stays logged in this long after its last use (the refresh token slides). */
    REFRESH_TOKEN_TTL_DAYS: positiveInt(1, 365).default(30),
    /** `Secure` flag on the refresh cookie. Defaults to on in production. */
    COOKIE_SECURE: z.stringbool().optional(),
    TRUST_PROXY: TrustProxySchema,

    // ---- Push reminders (docs/02-architecture.md §7) ----
    /** Generate a pair once with `pnpm --filter @habit/api vapid`. Without them reminders are off. */
    VAPID_PUBLIC_KEY: z.string().min(1).optional(),
    VAPID_PRIVATE_KEY: z.string().min(1).optional(),
    /** Who is sending, for push services to contact: a `mailto:` or `https:` URL. Defaults to APP_URL. */
    VAPID_SUBJECT: z
      .string()
      .regex(/^(mailto:|https:\/\/)/, 'VAPID_SUBJECT must start with mailto: or https://')
      .optional(),
    /** Also run the reminder worker inside the API process (for hosts with no separate worker). */
    RUN_WORKER: z.stringbool().default(false),
    /**
     * The job queue (pg-boss) needs a direct connection (advisory locks, LISTEN/NOTIFY): a pooled
     * URL in transaction mode, such as Neon's `-pooler` host, will not do. Falls back to DATABASE_URL.
     */
    DIRECT_DATABASE_URL: z.string().optional(),

    // ---- Email (password reset) ----
    /** The web app's public address, used in links inside emails. Defaults to the first CORS origin. */
    APP_URL: z.url({ error: 'APP_URL must be a URL' }).optional(),
    /** `log` writes emails to the log (development, tests). Defaults to `resend` when a key is set. */
    EMAIL_PROVIDER: z.enum(['log', 'resend']).optional(),
    RESEND_API_KEY: z.string().min(1).optional(),
    /** Resend's send endpoint. Only changes for tests (the e2e suite points it at a fake server). */
    RESEND_API_URL: z.url().default('https://api.resend.com/emails'),
    /** The sender shown on emails. Must be on a domain verified with the provider. */
    EMAIL_FROM: z.string().min(3).default('Habit Tracker <onboarding@resend.dev>'),
    /** How long a password-reset link works. */
    PASSWORD_RESET_TTL_MINUTES: positiveInt(5, 24 * 60).default(60),

    // ---- Rate limits, per client IP per minute (docs/06-api-and-sync.md §1) ----
    RATE_LIMIT_PER_MINUTE: positiveInt(1, 1_000_000).default(300),
    /** Register, login and password checks. */
    RATE_LIMIT_AUTH_PER_MINUTE: positiveInt(1, 1_000_000).default(10),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET is required in production',
      });
    }
  })
  .superRefine((env, ctx) => {
    if (Boolean(env.VAPID_PUBLIC_KEY) !== Boolean(env.VAPID_PRIVATE_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: [env.VAPID_PUBLIC_KEY ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY'],
        message: 'Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither',
      });
    }
    if (env.EMAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY is required when EMAIL_PROVIDER is resend',
      });
    }
  })
  .transform((env) => {
    const appUrl = (env.APP_URL ?? env.CORS_ORIGINS[0] ?? 'http://localhost:5173').replace(
      /\/+$/,
      '',
    );
    return {
      ...env,
      APP_URL: appUrl,
      VAPID_SUBJECT: env.VAPID_SUBJECT ?? appUrl,
      EMAIL_PROVIDER:
        env.EMAIL_PROVIDER ?? (env.RESEND_API_KEY ? ('resend' as const) : ('log' as const)),
      ENABLE_SWAGGER: env.ENABLE_SWAGGER ?? env.NODE_ENV !== 'production',
      JWT_SECRET: env.JWT_SECRET ?? DEVELOPMENT_JWT_SECRET,
      COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    };
  });

export type Env = z.output<typeof EnvSchema>;

/** Used by ConfigModule. Throws with every problem listed when the environment is invalid. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
