import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The database commands (DATABASE.md). Run from server/:
//
//   npm run db:populate  loads the sample data into an EMPTY database
//                        (refuses if there is data, so nothing is lost)
//   npm run db:reset     DELETES everything, then loads the sample data again
//   npm run db:empty     DELETES everything and leaves the tables empty
//   npm run db:status    row counts per table and the newest rows
//   npm run db:restart   restarts the MySQL container (data kept), then
//                        prints db:status: the data is still there
//
// The tables, triggers and sample data themselves are in schema.sql,
// triggers.sql and sampleData.js.

const SERVER = fileURLToPath(new URL('../../', import.meta.url));
const DOCKER_URL = 'mysql://root:queuesmart@localhost:3306/queuesmart';

// MySQL with binary logging on (the default) refuses CREATE TRIGGER from a
// user without SUPER unless log_bin_trust_function_creators is on.
const TRIGGER_PRIVILEGE = 'ER_BINLOG_CREATE_ROUTINE_NEED_SUPER';

const COMMANDS = ['populate', 'reset', 'empty', 'status', 'restart'];

function restartDocker() {
  if (process.env.DATABASE_URL !== DOCKER_URL) {
    throw new Error('db:restart only restarts the local Docker database (DATABASE_URL in server/.env is not it).');
  }
  console.log('Restarting the MySQL container (the data lives in a Docker volume, so it stays)...');
  const result = spawnSync('docker', ['compose', 'restart', 'mysql'], { cwd: SERVER, stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    throw new Error('Docker could not restart MySQL. Is Docker Desktop running? Try npm run db:start.');
  }
}

// After a restart MySQL takes a few seconds to accept logins again.
async function waitForDatabase(query) {
  for (let attempt = 1; ; attempt++) {
    try {
      await query('SELECT 1');
      return;
    } catch (error) {
      if (attempt === 30) throw new Error(`Can't reach the database at DATABASE_URL: ${error.message}`);
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
}

const when = (ms) => (ms == null ? '' : new Date(Number(ms)).toLocaleString());

async function printStatus({ query, counts }) {
  const [{ now }] = await query('SELECT NOW() AS now');
  console.log(`\nDatabase time: ${new Date(now).toLocaleString()}`);
  console.table(await counts());

  const newest = [
    [
      'Newest accounts',
      `SELECT c.email, p.fullName, c.role, c.createdAt FROM user_credentials c
       JOIN user_profiles p ON p.email = c.email ORDER BY c.createdAt DESC, c.id DESC LIMIT 3`,
    ],
    [
      'Newest check-ins',
      `SELECT e.id, p.fullName AS patient, s.name AS service, e.status, e.joinedAt
       FROM queue_entries e JOIN queues q ON q.id = e.queueId JOIN services s ON s.id = q.serviceId
       JOIN user_credentials c ON c.id = e.userId JOIN user_profiles p ON p.email = c.email
       ORDER BY e.joinedAt DESC LIMIT 3`,
    ],
    ['Newest finished visits', 'SELECT id, serviceName, date, outcome, leftAt FROM visit_history ORDER BY leftAt DESC LIMIT 3'],
  ];
  for (const [title, sql] of newest) {
    const rows = (await query(sql)).map(({ joinedAt, leftAt, ...row }) => ({
      ...row,
      ...(joinedAt !== undefined && { joinedAt: when(joinedAt) }),
      ...(leftAt !== undefined && { leftAt: when(leftAt) }),
    }));
    console.log(`\n${title}:`);
    if (rows.length) console.table(rows);
    else console.log('  (none)');
  }
}

async function main(command) {
  if (!COMMANDS.includes(command)) {
    throw new Error(`Unknown command "${command ?? ''}". Use one of: ${COMMANDS.join(', ')}.`);
  }
  if (command === 'restart') restartDocker();

  // Imported only now: mysql.js connects to DATABASE_URL as it loads.
  const { query, close } = await import('./mysql.js');
  const setup = await import('./setup.js');
  const { sampleData } = await import('./sampleData.js');

  try {
    await waitForDatabase(query);

    if (command === 'reset' || command === 'empty') {
      await setup.dropTables();
      console.log('Deleted every table and all data.');
    }
    await setup.createTables();

    if (command === 'populate' || command === 'reset') {
      if (!(await setup.isEmpty())) {
        throw new Error(
          'The database already has data, so the sample data was not loaded (nothing changed). ' +
            'Use npm run db:reset to wipe it and start over.'
        );
      }
      await setup.insertAll(sampleData());
      console.log('Loaded the sample data.');
    }
    if (command === 'empty') console.log('The tables are empty. Fill them with npm run db:populate.');

    await printStatus({ query, counts: setup.counts });
  } finally {
    await close();
  }
}

try {
  await main(process.argv[2]);
} catch (error) {
  console.error(`\n${error.message}`);
  if (error.code === TRIGGER_PRIVILEGE) {
    console.error(
      'This MySQL user may not create triggers while binary logging is on. Turn on the ' +
        'server setting log_bin_trust_function_creators (or use a user with SUPER), then run this again.'
    );
  }
  process.exitCode = 1;
}
