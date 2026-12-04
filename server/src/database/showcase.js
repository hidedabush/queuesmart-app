import { close } from './mysql.js';
import { sampleData } from './sampleData.js';
import { counts, createTables, dropTables, insertAll } from './setup.js';

// npm run db:showcase, for the final showcase and the two new features
// (reports and the history-based wait estimate). Wipes the database and loads
// the sample data (sampleData.js), which already has finished visits over the
// past weeks with realistic visit lengths, so both have history to use.
// Same result as npm run db:reset.

await dropTables();
await createTables();
const data = sampleData();
await insertAll(data);
console.log(`Loaded the sample data: ${data.history.length} finished visits.`);
console.log(await counts());

await close();
