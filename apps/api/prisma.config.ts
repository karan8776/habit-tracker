import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma 7 does not read .env by itself, so dotenv loads it above.
// This URL is used by the Prisma CLI only (migrations, studio). The running app connects with
// DATABASE_URL in PrismaService. Hosted databases often give a pooled URL for the app and a
// direct one for migrations: set DIRECT_DATABASE_URL to the direct one.
// It may be missing during `prisma generate` (e.g. on CI install), which is fine.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DIRECT_DATABASE_URL'] ?? process.env['DATABASE_URL'],
  },
});
