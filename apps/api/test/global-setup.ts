import { execFileSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './test-env.js';

/** Brings the test database up to date with all migrations before the integration tests run. */
export default function setup(): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    // Set both: prisma.config.ts prefers DIRECT_DATABASE_URL, which a developer's .env may point elsewhere.
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      DIRECT_DATABASE_URL: TEST_DATABASE_URL,
    },
  });
}
