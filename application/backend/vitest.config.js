import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    // Integration tests share the test database; sequential execution prevents race conditions.
    // Unit tests are fast enough that sequential execution adds negligible overhead.
    fileParallelism: false,
    // Allow 15 s for tests that deliberately simulate a 2-second timeout through the HTTP stack.
    testTimeout: 15000,
    // Top-level env ensures DATABASE_URL is available to globalSetup and all test workers
    // JWT_ACCESS_SECRET is a synthetic test-only fixture (Feature 03), never a real secret.
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/emp_dev_test',
      JWT_ACCESS_SECRET: 'vitest-synthetic-test-only-secret-32bytes!!',
    },
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.js'],
          environment: 'node',
          env: {
            NODE_ENV: 'test',
            LOG_LEVEL: 'silent',
            DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/emp_dev_test',
            JWT_ACCESS_SECRET: 'vitest-synthetic-test-only-secret-32bytes!!',
          },
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.js'],
          environment: 'node',
          fileParallelism: false,
          // Fake-timer tests that intentionally wait 2 s plus HTTP overhead need extra headroom
          testTimeout: 15000,
          globalSetup: ['tests/helpers/globalSetup.js'],
          env: {
            NODE_ENV: 'test',
            LOG_LEVEL: 'silent',
            DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/emp_dev_test',
            JWT_ACCESS_SECRET: 'vitest-synthetic-test-only-secret-32bytes!!',
          },
        },
      },
    ],
  },
});
