# QueueSmart — Mobile App + Backend (Assignment 3)

React Native + Expo. Runs on Android and iOS from one codebase.

QueueSmart runs the **walk-in line for a primary-care provider office**. Patients
check in for a same-day visit from their phone, wait wherever they like, and
come in when told. Front-desk staff call patients forward, mark them checked
in or a no-show, and open or close each visit type. The office's business
rules are in section 9.

---

## 1. Install the tools (once per machine)

1. **Node.js 24 LTS** — https://nodejs.org. Verify in a terminal:
   ```bash
   node -v   # must print v24.3+ (recommended), v22.13+, or v26+
   npm -v
   ```
   Node 20 and older are blocked: `.npmrc` makes `npm install` stop with an
   `EBADENGINE` error, so everyone runs a Node version that Expo still
   supports. `.nvmrc` pins 24 for anyone using `nvm` / `fnm`.
2. **Git** — https://git-scm.com
3. **VS Code** — https://code.visualstudio.com
4. **Expo Go 58** on your phone — App Store or Google Play. This is how you test
   without installing Xcode or Android Studio. The project is pinned to
   **Expo SDK 58** (React Native 0.88, React 19.3) to match Expo Go **58.x**.
   Check the version under Settings in the Expo Go app: Expo Go only opens
   projects for the SDK it was built for. An older Expo Go (57) shows an
   "incompatible SDK" error. Update it from the store. When the store moves to
   Expo Go 59, the project has to move to SDK 59 too (section 8).
5. **MySQL Workbench** (optional) — lets you view and edit the database's tables.
   The app does not need it. On Windows:
   ```bash
   winget install --id Oracle.MySQLWorkbench --source winget
   ```
   On a Mac, or without `winget`, download it from
   https://dev.mysql.com/downloads/workbench/. MySQL itself runs in Docker, or
   you install it yourself ([SETUP.md](SETUP.md)).

### VS Code extensions

Open the Extensions panel (`Ctrl/Cmd + Shift + X`) and install:

| Extension                                  | Why                                                                         |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| **Expo Tools** (Expo)                      | Autocomplete for `app.json`, route awareness, Expo commands                 |
| **ES7+ React/Redux/React-Native snippets** | `rnfe` + Tab scaffolds a screen component                                   |
| **Prettier – Code formatter**              | Keeps formatting identical across the team, so diffs show real changes only |
| **ESLint**                                 | Catches unused imports and broken hooks before you run the app              |
| **GitLens**                                | Shows who wrote each line — useful when the TA asks about contributions     |

Then open VS Code settings (`Ctrl/Cmd + ,`), search "format on save", and turn
it on. Everyone on the team should do this, or Prettier will reformat each
other's files and inflate the diffs.

---

## 2. Create the project

Already done — skip straight to step 3. This section is kept only so the
history makes sense: the project was created with

```bash
npx create-expo-app@latest queuesmart-app
```

chosen with the **default template** (it ships `expo-router`, the file-based
navigation this codebase relies on). It uses `src/app/` as the routes folder
(not a bare `app/` folder), which is an Expo template option — the structure
in section 4 reflects that.

> **Known trap:** the command above was run from _inside_ a folder that was
> itself already called `queuesmart-app`, so on disk the real project lives
> two levels deep, at `queuesmart-app/queuesmart-app/`. That inner folder is
> the one with `package.json` — see step 3.

---

## 3. Clone and run

```bash
git clone <repo-url>
cd queuesmart-app/queuesmart-app        # note: two levels, see the trap above
npm ci
npx expo start
```

`npm ci` installs exactly the versions in `package-lock.json`, so everyone gets
an identical, known-good tree. Re-run it after every `git pull` that changed
`package.json` or `package-lock.json`. See section 8 before adding or upgrading
any package.

If you ever see:

```
ConfigError: The expected package.json path: ...\package.json does not exist
```

it means you're one folder too shallow (or too deep) — `cd` until `dir` /
`ls` shows a `package.json` in the current folder, then run `npx expo start`
from there.

### Set up the database (once per machine)

The server keeps its data in a MySQL database on your own laptop. It will not
start until it can reach it. **[SETUP.md](SETUP.md) has the full steps**, both
automatic and manual. The short version, with Docker Desktop open:

```bash
cd server
npm run db:start    # creates server/.env, starts MySQL in Docker, adds the demo data
```

No Docker? Install MySQL yourself: [SETUP.md](SETUP.md), section 4B.

Each teammate has their own database, so your changes stay on your laptop.
When a teammate adds a table to `server/src/database/schema.sql`, run `npm run
db:migrate` (or `npm run db:start`) from `server/`. It creates any missing
tables and leaves existing ones alone. A change to an existing table needs
`npm run db:reset` (below), or an `ALTER TABLE` in Workbench to keep the data.

**Sample data.** `npm run db:start` (or `npm run db:seed`) fills an empty
database with:

- 5 visit types and their queues (Prescription Refill closed)
- 15 patients waiting in line
- 8 visits that already finished today (served, no-show, canceled, removed),
  so the admin dashboard's statistics have numbers
- the notifications those finished visits were sent, already read
- 3 past visits for the demo patient

| Account | Email | Password |
| --- | --- | --- |
| Office staff (admin) | `admin@queuesmart.test` | `Admin#2026` |
| Demo patient | `patient@queuesmart.test` | `Patient#2026` |

The other sample patients can't sign in: they were registered at the front
desk. To start over, run `npm run db:reset`. It **deletes every table and all
your data**, then rebuilds the tables and adds the sample data again.

**Growing sample data, triggers and dumps.** The database also enforces its
rules itself with triggers (`server/src/database/triggers.sql`, explained in
`docs/A4-database-design.txt` section 10), so `npm run db:migrate` after
pulling. These scripts change the data in your own database:

| Command | What it does |
| --- | --- |
| `npm run db:empty` | **Deletes** every table and all data, and creates them again empty. |
| `npm run db:populate` | Adds sample data on top of what is there: the demo data above if the database is empty, then on every open line a few visits that ended **today** and a few patients checking in now. Run it again to add more. |
| `npm run db:live` | Keeps the office moving: every few seconds someone checks in, is called, is seen or cancels, through the app's own queue code (history and notifications included). Ctrl+C stops. |
| `npm run db:dump` | Writes every table to `server/src/database/dump.sql`. |
| `npm run db:load` | **Replaces** every table with that dump (also loads with `mysql ... < dump.sql`). |

**Looking at the data in MySQL Workbench.**

1. Click **+** next to _MySQL Connections_. Set **Hostname** to `127.0.0.1`,
   **Port** to `3306`, **Username** to `root` and **Default Schema** to
   `queuesmart`. The password is `queuesmart` for the Docker database, or your
   own root password if you installed MySQL yourself.
2. Click **Test Connection**, then **OK**, and open the connection.
3. Run `select * from queue_entries where status in ('waiting', 'called');` to
   see who is in line. Finished visits stay in that table with their final
   status. `docs/A4-database-design.txt` explains every table.

### Start the app and the backend

Every screen reads and saves through the QueueSmart server in `server/`, and
the server keeps everything in the MySQL database: accounts, visit types,
queues, check-ins, notifications and visit history. The API is described in
`docs/A3-api-spec.txt`, and the A4 additions in
`docs/A4-database-design.txt`.

The easiest way to start the app and the server together is the batch file in
the project root:

.\start-all.bat

It starts the database (`npm run db:start`), then opens two windows:
**QueueSmart API** (the server on http://localhost:4000) and **QueueSmart
Expo** (the app). It installs the server packages the first time it runs.
Close those two windows to stop the app and the server. The Docker database
keeps running until you run `npm run db:down` in `server/`.

If you prefer two terminals, start the server yourself and leave it running:

```bash
cd server
npm ci          # first time, and after server/package.json changes
npm run dev     # API on http://localhost:4000, restarts when you save
```

Then run `npx expo start` in a second terminal from the project root.

To try the front desk, open _Office staff sign in_ and use the admin account
from the sample data. To try check-in, sign in as the demo patient.

The app finds the server on its own: on web it uses the same host on port
4000, and in Expo Go it uses the laptop address from the QR code. If that
does not work (for example with `--tunnel`), set the address yourself before
`npx expo start`, e.g. `EXPO_PUBLIC_API_URL=http://192.168.1.20:4000`.

Run the backend tests with `cd server && npm test`, or `npm run
test:coverage` for the coverage report (`server/coverage/index.html`). These
use in-memory data, so they never touch the database and need no `.env`.
After changing SQL in `server/src/database/`, also run `npm run test:mysql`,
which checks the real queries against your database and deletes the rows it
creates.

A QR code appears in the terminal. On your phone, open the **Camera app**
(iOS) or the **Expo Go** app (Android) and scan it, while your phone and
laptop are on the same Wi-Fi. Press `a` for an Android emulator or `w` for
web if you have them; there is no iOS simulator on Windows — use a physical
iPhone with Expo Go instead.

> On campus Wi-Fi, devices are often isolated from each other and the QR code
> will not connect. Run `npx expo start --tunnel` instead.

### Deploy for the demo (free, from one laptop)

One command puts QueueSmart online. The database, server and website run on
this laptop, and [Cloudflare Quick Tunnels](https://try.cloudflare.com) give
them a public `https://….trycloudflare.com` address. It needs no account and
costs nothing. Phones can use the website or the real app in Expo Go, on any
network.

Once per laptop: open Docker Desktop and install the tunnel client.

```bash
winget install --id Cloudflare.cloudflared    # Mac: brew install cloudflared
```

Then, from the project root, run `npm run deploy` (or double-click
`deploy-local.bat`). It:

1. starts MySQL in Docker and adds the demo data if the database is empty
2. builds the website into `dist/` (`npm run build:web`)
3. starts the server on port 4000, which serves the API and the website
4. prints the public **Website** address. Open it on any laptop or phone browser
5. starts Expo behind a second tunnel and prints a QR code plus an `exp://`
   link. Scan the QR code (or type the link) in Expo Go for the native app

The addresses change every run, so share them after starting. Keep the window
open during the demo: closing it (or Ctrl+C) takes the site offline, while
MySQL and its data stay in Docker. Flags: `npm run deploy -- --no-phone` (website
only), `npm run deploy -- --lan` (Expo Go on the same Wi-Fi, no second
tunnel). Run `npm run db:reset` in `server/` first if you want the demo to
start from the original sample data.

### Host it on Azure (three containers, nothing on the laptop)

`docker-compose.prod.yml` runs QueueSmart as three containers on one Azure
Linux VM:

```
Internet ──https──> frontend   Caddy: the website + a free HTTPS certificate
                       │ /api/*
                       ▼
                    backend    Node/Express (server/Dockerfile)
                       │ private Docker network
                       ▼
                    database   MySQL 8.4, data in a Docker volume on the VM disk
```

Only the frontend is open to the internet. On first start the backend creates
the tables and triggers and adds the demo data. Later restarts keep the data.

**1. Create the VM** (Azure portal → Virtual machines → Create):
- Image **Ubuntu Server 24.04 LTS**, size **B2s** (2 vCPU, 4 GB, about $0.05/hour)
- Authentication: SSH public key. Inbound ports: **SSH (22), HTTP (80), HTTPS (443)**
- After it's created: VM → Overview → **DNS name → Not configured**, and set
  a label, e.g. `queuesmart` → `queuesmart.<region>.cloudapp.azure.com`

**2. On the VM** (`ssh azureuser@<dns-name>`):

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
git clone https://github.com/hidedabush/queuesmart-app.git && cd queuesmart-app
git checkout <your-branch>
cp .env.prod.example .env
nano .env    # SITE_ADDRESS = the DNS name; three secrets from: openssl rand -hex 24
docker compose -f docker-compose.prod.yml up -d --build
```

The first build takes about 5 minutes. Then open `https://<dns-name>`.
Demo logins: `admin@queuesmart.test` / `Admin#2026`, `patient@queuesmart.test` / `Patient#2026`.
For Expo Go, start Expo with `EXPO_PUBLIC_API_URL=https://<dns-name>/api`.

**Day to day**
- Update after a push: `git pull && docker compose -f docker-compose.prod.yml up -d --build`
- Logs: `docker compose -f docker-compose.prod.yml logs -f backend`
- Back to the demo data: `docker compose -f docker-compose.prod.yml down -v`, then `up -d`
- **When you're done: delete the VM's resource group** in the portal, so it
  stops using credit. Stopping the VM alone still bills the disk and IP.

Test it on your own machine first (plain HTTP on port 8088): make a `.env`
with `SITE_ADDRESS=:80`, `HTTP_PORT=8088` and the three secrets, then run the
same `up` command and open http://localhost:8088.

---

## 4. Project structure

````
queuesmart-app/queuesmart-app/         the actual Expo project (package.json lives here)
  src/
    app/                        FRONT END — screens. File-based routes: the folder path IS the URL
      _layout.js                 wraps every screen; holds the shared state provider
      index.js                   temporary dev landing page (delete once Login lands)
      admin/                     STAFF (front desk)
        (tabs)/                  tab bar group — the brackets are not part of the URL
          dashboard.js           → /admin/dashboard       front desk board: every line at a glance
          services.js            → /admin/services        visit types (list)
        services/
          [id].js                → /admin/services/new    add a visit type
                                 → /admin/services/s1     edit a visit type
        queue/
          [serviceId].js         → /admin/queue/s1        one line: call next, checked in, no-show
      user/                      PATIENTS
        dashboard.js             → /user/dashboard        check-in status + open visit types
        join-queue.js            → /user/join-queue       check in (reason for visit, 911 notice)
        queue-status.js          → /user/queue-status     my place in line, cancel check-in
        history.js               → /user/history          past visits
        profile.js               → /user/profile
    frontend/                   FRONT END — everything the screens share
      theme.js                   colours, spacing, type scale, urgency labels — import, do not hardcode
      checkInStatus.js           what the patient is told at each stage (shared by 3 screens)
      components/                Button.js, Field.js, Pill.js, QueueRow.js, Toast.js, ...
      hooks/useLayout.js         breakpoints
      state/ServicesStore.js     useServices() / useQueue() — what the screens read and call
    api/                        API CLIENT — the only code that talks to the server
      client.js                  request(): server address and error handling
      services.js                listServices, createService, updateService, getStats, ...
      queue.js                   check-in, my queue, and the front desk line (docs/A3-api-spec.txt §5)
  server/                       BACK END (A3) — separate Node + Express app, own package.json
    src/
      app.js                     the Express app; index.js starts it on port 4000
      api/                       "Back-end / API" box: routes, controllers, middleware,
                                 validation, business services (services, wait estimate,
                                 stats, queue, officeRules). Teammates add auth, history,
                                 and the notifications/ folder here.
      database/                  "Database [SQL]" box: MySQL connection, schema.sql, migrate.js,
                                 seed data, and repositories/ (all the SQL queries)
    tests/                       Vitest unit + supertest API tests
      fakes/                     in-memory repositories that `npm test` uses instead of MySQL
      mysql/                     checks the real repositories (`npm run test:mysql`)
  docs/                         A3 proposal, API spec, testing plan, change log

Calls only go downwards: **screens → frontend/state → src/api → (HTTP) → server**.
A screen never calls the server directly; it uses the hooks in `ServicesStore.js`. The screens live in
`src/app/` rather than inside `src/frontend/` because Expo Router requires
the routes folder to be there.

**Adding a screen:** create a file under `src/app/`. The path becomes the
route. `src/app/user/history.js` is reachable at `/user/history` with no
config.

**Navigating:**
```js
import { useRouter } from 'expo-router';
const router = useRouter();
router.push('/admin/services');   // go forward
router.back();                    // go back
````

---

## 5. Working as a team without conflicts

The four A2 screen groups touch different files, so parallel work is safe as
long as everybody follows this:

```bash
git checkout main
git pull
git checkout -b feature/admin-dashboard   # one branch per screen group
# ...work, committing as you go...
git add .
git commit -m "Add admin dashboard summary and service rows"
git push -u origin feature/admin-dashboard
```

Then open a pull request on GitHub and have a teammate review it.

Rules that prevent most merge pain:

- **Never commit directly to `main`.**
- **Commit often, in your own name.** The TA grades contribution from commit
  history, so four commits on the last night looks the same as no work.
- **`src/frontend/theme.js`, `src/frontend/state/ServicesStore.js` and
  `src/database/seed.js` are shared.** If you need a new colour or a new mock
  field, say so in the group chat before editing, or two people will change
  the same lines.
- All paths above are relative to `queuesmart-app/queuesmart-app/` (see
  section 4) — run every `git`/`npm`/`npx` command from inside that folder.
- Write commit messages that say what changed, not "update" or "fix".

Make sure `.gitignore` includes `node_modules/` and `.expo/`. The Expo template
adds these already — check before the first push, because committing
`node_modules` makes the repo unusable.

---

## 6. Taking the screenshots for the report

- iOS Simulator (macOS only): `Cmd + S`. Android emulator: camera button in
  the sidebar. On Windows there is no iOS simulator — use a physical iPhone
  with Expo Go instead.
- Physical phone: normal screenshot, then AirDrop or email it to yourself.
- Take each screen in a **clean state** — no keyboard open, no half-typed text
  — except the validation screenshot, where the errors are the point.
- For the Service Management screen, submit **two** screenshots: the empty form
  with validation errors showing, and a completed form. The rubric asks for
  validations and errors are the only way to show them.

---

## 7. What is deliberately not here

- No auth on the server yet. The service endpoints are open until the auth
  module adds the staff-only check (marked `TODO(auth)` in
  `server/src/api/routes/index.js`).
- The queue, notification and history modules are not on the server yet (see
  "A3 status" in section 3).

---

## 8. Dependencies and security

**Adding or upgrading packages.** Use `npx expo install <package>` instead of
`npm install <package>`. Expo picks the version that matches SDK 58 and what
Expo Go 58 ships natively; a mismatched native package usually crashes on
launch. **Do not bump `expo` to 59** unless every teammate's Expo Go has moved
to 59 too. After any change, run:

```bash
npx expo install --check   # every package matches the SDK
npx expo-doctor            # all checks should pass
```

**Never run `npm audit fix --force`.** It "fixes" the advisory below by
downgrading Expo to SDK 52, which breaks the app in Expo Go 58.

**Known `npm audit` result: 3 moderate, all from 1 package.** `npm audit`
lists every package that sits above a vulnerable one, so one vulnerable
package shows up as 3 lines (`minimatch` → `@expo/fingerprint` → `expo`).

| Advisory | Where it comes from | Why it is accepted |
| --- | --- | --- |
| `minimatch` 7.0.0–11.0.7 — slow matching of crafted glob patterns, and `escape()` mismatches ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)) | `@expo/fingerprint` on your laptop: it hashes project files to tell whether a native rebuild is needed | It only matches glob patterns from Expo's own config, never user input, and it never ships in the app. It clears when Expo releases a patched `@expo/fingerprint`; `npx expo install expo@~58 --fix` will pick that up. |

The SDK 57 advisories (`braces`, `node-forge`, `decode-uri-component`) are
gone in SDK 58. The `uuid` override for `xcode` was removed too: SDK 58 uses
`xcode@4`, which no longer depends on `uuid`. Any **new** advisory beyond
the one above should be looked at, not ignored.

The server (`server/`) has its own packages: `cd server && npm audit` should
report 0 vulnerabilities.

**`server/tsconfig.json` is load-bearing.** The server is plain JavaScript,
but Vitest (through Vite) reads the nearest `tsconfig.json`. Without the
server's own file it walks up to the app's, whose SDK 58 settings make every
test file fail with "Vitest failed to find the runner". Keep it, and keep its
`include` covering all of `server/`.

**Gesture Handler 3.** SDK 58 moves `react-native-gesture-handler` to v3. The
`Gesture.Pan()` builder used for swiping away notifications
(`src/app/user/dashboard.js`) still works but is deprecated in favour of hooks
(`usePanGesture`). Move to the hooks before the builder is removed in a later
release.

**Why Reanimated and Worklets are listed even though no screen imports them.**
`expo-router` depends on `react-native-drawer-layout`, which requires them, so
npm installs them either way. Listing them pins them to the exact versions
Expo Go ships natively.

---

## 9. Provider office business rules

Capacity rules live in `server/src/api/services/officeRules.js`; the
check-in and queue rules move there when the queue module is built. For now
the screens read the numbers and wording from `src/frontend/rules.js`. Change
a rule there, not in a screen.

| #   | Rule                                                                                                                                                                                                 | Where you see it                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| 1   | **Visit types, not services.** Each has an expected duration, an urgency (Routine / Standard / Urgent) and a **daily capacity**.                                                                     | Staff › Visit types              |
| 2   | **Check-in needs a reason for the visit** (3–120 characters). Only staff see it.                                                                                                                     | Patient › Check in               |
| 3   | **One check-in at a time.** Cancel the current one to choose a different visit type.                                                                                                                 | Patient › Check in               |
| 4   | **Check-in closes automatically when a line is full** (waiting ≥ capacity). Capacity can't be set below the number already in line.                                                                  | "Full for today" / "Full" tags   |
| 5   | **Not for emergencies.** A 911 notice appears wherever a patient checks in.                                                                                                                          | Patient › Dashboard, Check in    |
| 6   | **Status follows your place in line:** _Waiting_ → _Head to the office_ once 2 or fewer patients are ahead → _It is your turn_ when called.                                                          | Patient › Dashboard, My check-in |
| 7   | **Front desk flow:** _Call next patient_ → _Checked in_ (name + date of birth confirmed at the desk) or _No-show_ after a 10-minute grace period. Only one patient per line can be called at a time. | Staff › line screen              |
| 8   | **Privacy:** lists show first name + last initial ("Maria G."). Notifications never include the reason for the visit, because they can appear on a lock screen.                                      | Everywhere                       |
| 9   | **Closing a visit type stops new check-ins only.** Patients already in line keep their place.                                                                                                        | Staff › Front desk toggles       |
| 10  | **A visit type can't be deleted while anyone is in its line** (or being called). Close it and let the line clear first.                                                                              | Staff › Edit visit type          |

Registration asks for **full legal name and date of birth**, the two
identifiers the front desk checks against a photo ID.

**To demo the whole loop** (once the queue and history modules are on the
server): register a patient → check in for _Minor Injury_ → Profile › Log out
→ _Office staff sign in_ → open _Minor Injury_ → call next until the patient
is called → back out to the patient sign-in and log in again: the dashboard
says _It is your turn_ → back to staff → _Checked in_ → the patient's visit
history shows _Seen_.

Kept out on purpose, to keep A2 simple: same-day rescheduling, appointment
times, insurance capture, SMS (A1's external system), and automatic no-show
timers. The 10-minute grace period is guidance for staff, not a timer.
