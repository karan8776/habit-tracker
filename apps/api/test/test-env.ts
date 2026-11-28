import 'dotenv/config';

/** Integration tests always run against a separate database, never the dev one. */
export const TEST_DATABASE_URL =
  process.env['TEST_DATABASE_URL'] ?? 'postgresql://habit:habit@localhost:5432/habit_tracker_test';
