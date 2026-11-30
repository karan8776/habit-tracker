# 07 · Deployment

The app runs on **Neon** (database), **Render** (API) and **Vercel** (web app), all in or near **Singapore**.
The repository already contains the host configuration:

| File | What it sets up |
|------|-----------------|
| `render.yaml` | Render Blueprint: the API web service (Docker, free plan, Singapore, deploys `main`, health check) |
| `apps/web/vercel.json` | Vercel build (pnpm 10 + Turborepo) and the `/api` forwarding to Render |
| `apps/api/Dockerfile` | The API image: applies migrations on start, then runs the server |

```
Browser ──► https://habit-tracker-xaugzt.vercel.app        (Vercel: static web app)
              │  /api/*  is forwarded (rewrite) to ↓
              └────────► https://habit-tracker-api-xaugzt.onrender.com  (Render: API, Singapore)
                                   └──► Neon Postgres (AWS ap-southeast-1, Singapore)
```

Forwarding `/api` through Vercel keeps the API on the **same origin** as the app. That's what the login cookie needs from Phase 1, especially on iPhone Safari ([Architecture §4.3](02-architecture.md#43-authentication--sessions-each-device-has-its-own-session)). It also means you don't need your own domain to start.

> The hosts change their dashboards often, so button names may differ slightly from the steps below.

## 0. GitHub: deploy from `main`

Render and Vercel deploy the **`main`** branch. In GitHub → repository **Settings → General → Default branch**, choose `main`.
From now on, each roadmap phase is merged into `main` with a pull request, and every merge deploys automatically.

## 1. Database: Neon

1. **New project**: name `habit-tracker`, region **AWS Asia Pacific (Singapore) `ap-southeast-1`**. The default Postgres version is fine.
2. Open **Connect** on the project dashboard and copy two connection strings:
   - with **Connection pooling ON** (the host contains `-pooler`) → this is `DATABASE_URL`
   - with **Connection pooling OFF** → this is `DIRECT_DATABASE_URL` (used only for migrations)
3. Keep them private. They contain the database password.

## 2. API: Render (Blueprint)

1. **New → Blueprint**, connect GitHub if asked, and choose the `habit-tracker` repository.
2. Render reads `render.yaml` and shows the service **`habit-tracker-api-xaugzt`**. Paste:
   - `DATABASE_URL` → the pooled Neon string
   - `DIRECT_DATABASE_URL` → the direct Neon string
3. **Apply**. The first Docker build takes a few minutes. When it's live, open
   `https://habit-tracker-api-xaugzt.onrender.com/api/v1/ready`. It should show `{"status":"ok", … "database":{"status":"up"} …}`.
4. **Check the service URL** at the top of the service page. If it isn't exactly `https://habit-tracker-api-xaugzt.onrender.com`, update the `destination` in `apps/web/vercel.json` to match.

## 3. Web app: Vercel

1. **Add New → Project**, then import the `habit-tracker` repository.
2. **Project name:** `habit-tracker-xaugzt` (this gives `https://habit-tracker-xaugzt.vercel.app`).
3. **Root Directory:** `apps/web`. Leave the build settings as detected: `apps/web/vercel.json` provides them.
4. **Deploy.**
5. Open the app → **Settings** → *System status* should say **API: healthy**.
6. If Vercel gave a different address, set `CORS_ORIGINS` on Render (service → Environment) to that address.

## 4. Install it on your phone

Open the Vercel address on your phone. Use **Share → Add to Home Screen** (iPhone, Safari) or **⋮ → Install app** (Android, Chrome).

## Optional: your own domain

Add `app.yourdomain.com` in Vercel (Project → Domains) and update `CORS_ORIGINS` on Render to include it. Both hosts issue HTTPS certificates automatically.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| First request after a while takes ~1 minute | Normal on Render's free plan: the API sleeps after ~15 minutes without traffic. A paid instance stays awake |
| Render log mentions `channel_binding` | Remove `&channel_binding=require` from both Neon URLs in Render's environment settings |
| Render log: `Invalid environment configuration` | A required variable is missing or malformed. The message lists which one (from Phase 1, `JWT_SECRET is required in production` means the Blueprint hasn't been synced: open the Blueprint and **Sync**, or add `JWT_SECRET` by hand) |
| Logging in works but every reload goes back to Log in | The refresh cookie isn't reaching the API: the app must call `/api` on its **own** origin (the Vercel rewrite), not the `onrender.com` address |
| Every user gets "Too many requests" at once | `TRUST_PROXY` isn't set, so all requests appear to come from the load balancer's IP |
| Migrations fail on start | Check that `DIRECT_DATABASE_URL` is the **non-pooled** Neon string |
| App shows **API: unreachable** | The `destination` in `apps/web/vercel.json` doesn't match the Render URL, or the API is still starting |
| Render rejects `render.yaml` | It shows the problem in the Blueprint preview before creating anything. Report it so the file can be fixed |

## Environment variables (reference)

| Name | Where | Required | Notes |
|------|-------|----------|-------|
| `DATABASE_URL` | Render | ✅ | Neon pooled connection string |
| `DIRECT_DATABASE_URL` | Render | recommended | Neon direct string, for `prisma migrate deploy` **and the reminder job queue** (pg-boss needs advisory locks and `LISTEN`, which Neon's pooled `-pooler` host does not support) |
| `CORS_ORIGINS` | Render | ✅ | Set in `render.yaml`. Comma-separated web app addresses |
| `LOG_LEVEL` | Render | optional | Set to `info` in `render.yaml` |
| `JWT_SECRET` | Render | ✅ | Signs access tokens, at least 32 characters. `render.yaml` has Render generate it (`generateValue`). Rotating it is safe: devices get a 401 and silently refresh their access token with their session cookie |
| `TRUST_PROXY` | Render | recommended | `true` in `render.yaml`: requests arrive through Vercel and Render's load balancer, so rate limits need the forwarded client IP |
| `COOKIE_SECURE` | Render | optional | `Secure` flag on the refresh cookie. On by default in production |
| `JWT_ACCESS_TTL_SECONDS` · `REFRESH_TOKEN_TTL_DAYS` | Render | optional | Defaults: 900 (15 minutes) and 30 days |
| `RATE_LIMIT_PER_MINUTE` · `RATE_LIMIT_AUTH_PER_MINUTE` | Render | optional | Per client IP. Defaults: 300 and 10 |
| `APP_URL` | Render | optional | The web app's address, used in links inside emails. Defaults to the first `CORS_ORIGINS` entry |
| `RESEND_API_KEY` · `EMAIL_FROM` | Render | for password reset | Without a key, the API logs "email was not sent" and nobody can reset a password. `EMAIL_FROM` must be on a domain verified in Resend (the default only reaches the account owner) |
| `PASSWORD_RESET_TTL_MINUTES` | Render | optional | How long a reset link works. Default 60 |
| `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY` | Render | for reminders | A key pair from `pnpm --filter @habit/api vapid`. Without them reminders are off and the app hides the switch. Keep the pair: changing it makes every saved subscription invalid |
| `VAPID_SUBJECT` | Render | optional | A `mailto:` or `https:` contact for push services. Defaults to `APP_URL` |
| `RUN_WORKER` | Render | optional | `true` (in `render.yaml`) runs the reminder worker inside the API. Leave it off if you run `node dist/worker.js` as its own service |
| `APP_VERSION` | Render | optional | Shown by `/api/v1/health` |
| `ENABLE_SWAGGER` | Render | optional | Off in production by default |
| `PORT` | Render | automatic | Render provides it, and the API listens on it |
| `VITE_API_URL` | Vercel | no | Only if you stop using the `/api` rewrite |

## Password-reset email and push reminders (Phase 6)

Both are optional and off until configured.

**Email.** Create a [Resend](https://resend.com) account, verify a sending domain, and set `RESEND_API_KEY` and `EMAIL_FROM` on the API. Any other provider can be added behind the `Mailer` class (`apps/api/src/common/mail/`). Until a key is set, "Forgot password" still answers normally (it never says which emails exist), but nothing is sent; the log says so.

**Reminders.** Run `pnpm --filter @habit/api vapid` once, and put the two keys in `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`. The worker (pg-boss, in the same database) wakes every minute, so there is nothing else to provision. Either:

- **`RUN_WORKER=true`** (the `render.yaml` default): the API process sends reminders. Simple, but **Render's free web service sleeps after 15 minutes without traffic, and a sleeping API sends nothing.** Keep it awake with an uptime check on `/api/v1/health` (every 5 minutes), or
- run `node dist/worker.js` as its own always-on service (a Render *background worker* is a paid plan) with the same environment, and leave `RUN_WORKER` off.

Reminders arrive at the habit's intention time in the user's time zone, up to 30 minutes late if the worker was down. A reminder that was missed is not sent later. On iPhone, notifications work only once the app is installed to the Home Screen (iOS 16.4 or newer).

## Other hosts

Any Docker host works for the API (build from the **repository root** with `-f apps/api/Dockerfile`, health check `/api/v1/health`), and any static host works for `apps/web/dist`, as long as it forwards `/api/*` to the API and serves `index.html` for other paths. On Netlify, a `_redirects` file with `/api/*  https://YOUR-API-HOST/api/:splat  200` and `/*  /index.html  200` does this.

## Notes for later

- **Image size:** the runtime image includes the Prisma CLI so the container can migrate itself (about 770 MB uncompressed). When deploys get frequent, run migrations as a separate release step and drop the CLI from the runtime image.
- **Scaling:** the API is stateless, so add instances in Render's settings. Keep `DATABASE_URL` on the pooled connection when running several.
- **Cost:** free tiers are fine for personal use. Check current pricing on each host before upgrading.
