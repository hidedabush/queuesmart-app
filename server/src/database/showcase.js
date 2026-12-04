import { makeRandom, pastVisits } from './mock/activity.js';
import { close } from './mysql.js';
import * as servicesRepo from './repositories/servicesRepo.js';
import { counts, createTables, demoData, dropTables, insertAll } from './setup.js';

// npm run db:showcase, for final showcase and for da two new functionalities
// Wipes the database, loads the demo data, then adds 7 days of finished
// visits so reports and the wait-time estimate have history to use.
// db:populate only makes visits for today, which is why this exists.

const DAYS = 7;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const random = makeRandom(42); // fixed seed so every run gives the same data

await dropTables();
await createTables();
await insertAll(demoData());

const services = await servicesRepo.list();
const today = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
const all = { users: [], queueEntries: [], history: [], notifications: [] };

for (let back = 1; back <= DAYS; back++) {
  const day = today - back * DAY;
  const weekday = new Date(day).getUTCDay();
  if (weekday === 0 || weekday === 6) continue; // skip weekends

  // three blocks per day: ending 18:00, 21:00 and 23:00 UTC
  for (const endHour of [18, 21, 23]) {
    const rows = pastVisits({ services, now: day + endHour * HOUR, random });
    all.users.push(...rows.users);
    all.queueEntries.push(...rows.queueEntries);
    all.history.push(...rows.history);
    all.notifications.push(...rows.notifications);
  }
}

await insertAll(all);
console.log(`Added ${all.history.length} finished visits over the last ${DAYS} days.`);
console.log(await counts());

await close();