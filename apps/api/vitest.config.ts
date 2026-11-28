import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './test/test-env.js';

export default defineConfig({
  // SWC (instead of Vite's default transformer) emits the decorator metadata NestJS needs for DI.
  plugins: [swc.vite()],
  test: {
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: TEST_DATABASE_URL,
      CORS_ORIGINS: 'http://localhost:5173',
      // Test files log in many times from one IP. The rate-limit test lowers it again.
      RATE_LIMIT_AUTH_PER_MINUTE: '1000',
    },
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/**/*.e2e-spec.ts'],
          globalSetup: ['test/global-setup.ts'],
          // Test files share one database: run them one at a time.
          fileParallelism: false,
        },
      },
    ],
  },
});
