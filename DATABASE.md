# Database commands

Run from `server/`, with Docker Desktop open.

| Command | What it does |
| --- | --- |
| `npm run db:start` | Starts MySQL in Docker, creates the tables, loads the sample data if empty. |
| `npm run db:populate` | Loads the sample data into an **empty** database. Refuses if there is data. |
| `npm run db:reset` | **Deletes everything**, then loads the sample data again. |
| `npm run db:empty` | **Deletes everything** and leaves the tables empty. |
| `npm run db:status` | Row counts per table, plus the newest accounts, check-ins and visits. |
| `npm run db:restart` | Restarts the MySQL container (data kept), then shows `db:status`. |
| `npm run db:down` | Stops MySQL. The data stays in the Docker volume. |

**Sign in:** admin `admin@queuesmart.test` / `Admin#2026`, patient
`patient@queuesmart.test` / `Patient#2026`. The 12 other sample patients have no
password.

**Sample data:** 10 visit types and their queues, 14 accounts, 42 past visits
(Sep 8–Dec 3 2026, 10 of them the demo patient's), and a "today" with 4
finished visits and 9 patients in line. Every table has at least 10 rows.
Seen visits take realistic, varied times, so **Reports** and the wait estimate
have real numbers. `npm run db:showcase` does the same as `db:reset`.

## Showing that the data persists (MySQL Workbench)

Connection: host `127.0.0.1`, port `3306`, user `root`, password `queuesmart`,
schema `queuesmart`.

1. `npm run db:reset`, then start the app (`start-all.bat`).
2. In Workbench, run:
   ```sql
   SELECT * FROM queue_entries ORDER BY joinedAt DESC LIMIT 5;
   SELECT * FROM services;
   ```
3. In the app, change something: sign in as the patient and check in, or as
   the admin add a visit type or call the next patient.
4. Run the queries again (Ctrl+Shift+Enter). The new rows are there.
5. `npm run db:restart` (or close everything, `npm run db:down`, then
   `start-all.bat`). Run the queries again: the rows are still there.

## On the Azure VM

Over SSH, in `~/queuesmart-app`:

```bash
docker compose -f docker-compose.prod.yml exec backend npm run db:reset    # or db:populate, db:empty, db:status
docker compose -f docker-compose.prod.yml restart database                 # restart MySQL, data kept
```
