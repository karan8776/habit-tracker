import { execFileSync } from 'node:child_process';
import { deleteAllUsers } from './helpers/database.js';
import { TEST_DATABASE_URL } from './test-env.js';

/**
 * Brings the test database up to date with all migrations, then empties it,
 * before the integration tests run.
 */
export default async function setup(): Promise<void> {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    // Set both: prisma.config.ts prefers DIRECT_DATABASE_URL, which a developer's .env may point elsewhere.
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      DIRECT_DATABASE_URL: TEST_DATABASE_URL,
    },
  });
  await deleteAllUsers(TEST_DATABASE_URL);
}
