import { createApp } from './app.js';
import { query } from './database/mysql.js';

const PORT = Number(process.env.PORT) || 4000;

// Local development only: a fixed fallback so the server starts without any
// setup. Set JWT_SECRET yourself for anything that is not a local demo.
if (process.env.NODE_ENV !== 'production') {
  process.env.JWT_SECRET ??= 'queuesmart-dev-secret-change-me';
}

// Locally, stop here with a clear message if the database can't be reached.
// Hosted (production), the database is on a laptop that may be off: keep
// serving so the website loads and shows its error state, and every request
// tries the database again.
try {
  await query('SELECT 1');
} catch (error) {
  console.error(`Can't reach the database: ${error.message}`);
  if (process.env.NODE_ENV !== 'production') process.exit(1);
  console.error('Starting anyway (production); requests will retry the database.');
}

// Listen on every network interface so a phone on the same Wi-Fi can reach it.
createApp().listen(PORT, '0.0.0.0', () => {
  console.log(`QueueSmart API listening on http://localhost:${PORT}`);
});
