# 07 · Deployment

How to put the app online. The **proposed defaults** from the roadmap are **Neon** (database), **Render** (API) and **Vercel** (web app). Any host that runs a Docker image and any static host works the same way.

> These hosts change their dashboards often, so button and setting names may differ slightly. The pieces you need stay the same.

```
Browser ──► app.yourdomain.com (Vercel: static web app)
              │  /api/*  is forwarded (rewrite) to ↓
              └────────► API (Render: Docker image apps/api/Dockerfile) ──► Postgres (Neon)
```

Forwarding `/api` through the web host keeps the API **same-origin** with the app. That's what the refresh-token cookie needs from Phase 1, especially on iPhone Safari ([Architecture §4.3](02-architecture.md#43-authentication--sessions-each-device-has-its-own-session)).

## 1. Database (Neon or any managed Postgres 16+)

1. Create a project and a database (for example `habit_tracker`).
2. Copy **two** connection strings:
   - **Pooled** → `DATABASE_URL` (used by the running API)
   - **Direct** (non-pooled) → `DIRECT_DATABASE_URL` (used only for migrations)

   Both usually end with `?sslmode=require`.
3. Turn on automated backups / point-in-time recovery if your plan offers it.

## 2. API (Render, or Railway / Fly.io / any Docker host)

Create a web service from this GitHub repository:

| Setting | Value |
|---------|-------|
| Runtime | Docker |
| Dockerfile path | `apps/api/Dockerfile` |
| Docker build context | `.` (the repository root, because the image also needs `packages/shared`) |
| Health check path | `/api/v1/health` |
| Port | `3000` (or set `PORT`) |

Environment variables:

| Name | Example | Required |
|------|---------|----------|
| `DATABASE_URL` | pooled connection string | ✅ |
| `DIRECT_DATABASE_URL` | direct connection string | recommended |
| `CORS_ORIGINS` | `https://app.yourdomain.com` | ✅ |
| `APP_VERSION` | the git commit (many hosts expose it as a variable) | optional |
| `LOG_LEVEL` | `info` | optional |
| `ENABLE_SWAGGER` | `false` (default in production) | optional |

On every start the container runs `prisma migrate deploy` (it applies only pending migrations, so it's safe to repeat) and then starts the server.
Check it worked: `https://<api-host>/api/v1/ready` returns `{"status":"ok", …}`.

## 3. Web app (Vercel, or Netlify / Cloudflare Pages)

| Setting | Value |
|---------|-------|
| Root directory | `apps/web` |
| Install command | `pnpm install --frozen-lockfile` (detected automatically) |
| Build command | `cd ../.. && pnpm turbo run build --filter=@habit/web` (builds `packages/shared` first) |
| Output directory | `dist` |

Then add `apps/web/vercel.json`, replacing the API host:

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://YOUR-API-HOST/api/:path*" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

The first rule forwards API calls. The second makes deep links like `/habits` load the app.
Netlify's equivalent is a `_redirects` file with `/api/*  https://YOUR-API-HOST/api/:splat  200` and `/*  /index.html  200`.

> Alternative without a rewrite: set `VITE_API_URL=https://api.yourdomain.com/api/v1` at build time and put the API on a subdomain of the **same** domain. Don't mix unrelated default domains (`*.vercel.app` + `*.onrender.com`), because Safari will block the login cookie.

## 4. Custom domain

Point `app.yourdomain.com` at the web host (and optionally `api.yourdomain.com` at the API host). Both platforms issue HTTPS certificates automatically.

## 5. Verify

1. Open the app → **Settings** → *System status* shows **API: healthy**.
2. On a phone, use **Add to Home Screen** (Safari) or **Install app** (Chrome) to install it.

## Notes for later

- **Image size:** the runtime image includes the Prisma CLI so the container can migrate itself (about 770 MB uncompressed). When deploys get frequent, run migrations as a separate release step and drop the CLI from the runtime image.
- **Scaling:** the API is stateless, so add instances in the host's settings. Keep `DATABASE_URL` on the pooled connection when running several instances.
- **Cost:** free tiers are fine to start with. Free API tiers may sleep when idle, so the first request after a pause is slow. Check current pricing on each host.
