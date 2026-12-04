import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fakes = fileURLToPath(new URL('./tests/fakes/repositories/', import.meta.url));

export default defineConfig({
  resolve: {
    // Tests never touch a MySQL database. The services (and the mock-data
    // engine in src/database/mock/) import their repositories as
    // '../../database/repositories/xRepo.js', and only those imports get the
    // in-memory stand-ins. A test that imports a real
    // repository by its own path ('../../src/database/...') still gets it:
    // tests/unit/repositories.test.js with a mocked connection, and
    // tests/mysql/ against a real database (vitest.mysql.config.js).
    alias: [
      {
        find: /^\.\.\/\.\.\/database\/repositories\/(\w+Repo\.js)$/,
        replacement: `${fakes}$1`,
      },
    ],
  },
  test: {
    environment: 'node',
    setupFiles: ['tests/setup.js'],
    exclude: ['**/node_modules/**', 'tests/mysql/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      // index.js only starts the listener; db.js, start.js and showcase.js
      // only read the command line, run Docker and print (their logic is in
      // setup.js); testEmail.js only reads the command line and calls
      // email.js; sampleData.js is data, not logic
      // (tests/unit/databaseSetup.test.js still checks it).
      exclude: [
        'src/index.js',
        'src/database/start.js',
        'src/database/db.js',
        'src/database/showcase.js',
        'src/database/sampleData.js',
        'src/api/notifications/testEmail.js',
      ],
      reporter: ['text', 'html'],
      // The brief asks for 70-80%; the team keeps it at 95% or more. The run
      // fails if any of the four drops below this.
      thresholds: { lines: 95, functions: 95, branches: 95, statements: 95 },
    },
  },
});
