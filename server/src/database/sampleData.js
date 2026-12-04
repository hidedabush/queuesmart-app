// The sample data `npm run db:populate` and `npm run db:reset` load: a
// primary-care office that takes same-day walk-in visits. All people are
// fictional. Every table gets at least 10 rows.
//
//   - 10 visit types (and so 10 queues), 2 of them closed
//   - 14 accounts: the admin, the demo patient and 12 other patients
//   - 42 finished visits on fixed past dates (Sep 8 - Dec 3 2026), 10 of
//     them the demo patient's, each with its queue entry, history row and
//     notices. Seen visits take realistic, varied times (VISIT_LENGTH), and
//     every open visit type has 3+ of them, so the history-based wait
//     estimate and the admin report have real numbers to work with
//   - "today", worked out when the script runs, so the admin dashboard has
//     numbers: 4 visits that already ended and 9 patients in line
//
// The past rows are identical on every reset, so they can be pointed at in
// MySQL Workbench before and after a restart. The demo patient is not in
// line, so they can check in during a demo.

import { scryptSync } from 'node:crypto';
import { calledMessage, joinedMessage } from '../api/notifications/messages.js';

const MINUTE = 60_000;
// Past visits are written in office time (US Central).
const OFFICE_OFFSET = '-06:00';

// [id, name, description, expectedDuration, priority, capacity, isOpen]
const SERVICES = [
  ['s1', 'Sick Visit', 'Fever, cough, sore throat, ear pain, rashes, and other new symptoms.', 15, 'medium', 15, true],
  ['s2', 'Minor Injury', 'Sprains, small cuts, and minor burns that are not an emergency.', 20, 'high', 8, true],
  ['s3', 'Lab Work', 'Blood draws and specimen collection for tests your provider ordered.', 10, 'low', 20, true],
  ['s4', 'Vaccinations', 'Flu shots, boosters, and routine immunizations.', 5, 'low', 20, true],
  ['s5', 'Prescription Refill', 'A quick provider review to renew a medication you already take.', 10, 'low', 10, false],
  ['s6', 'Physical Exam', 'Annual wellness, school, sports, and work physicals.', 30, 'low', 6, true],
  ['s7', 'Blood Pressure Check', 'A nurse reading and a quick review of your numbers.', 5, 'medium', 12, true],
  ['s8', 'Allergy Consultation', 'Seasonal and food allergy symptoms, and a treatment plan.', 20, 'medium', 6, false],
  ['s9', 'Wound Care', 'Dressing changes, stitch removal, and checks on healing wounds.', 15, 'high', 8, true],
  ['s10', 'TB Skin Test', 'Tuberculosis skin test placement for work or school.', 5, 'low', 10, true],
].map(([id, name, description, expectedDuration, priority, capacity, isOpen]) => ({
  id,
  name,
  description,
  expectedDuration,
  priority,
  capacity,
  isOpen,
}));

// Demo-only password hashes, with a fixed salt so they never change. Real
// accounts get a random salt at registration.
function demoPasswordHash(password, salt) {
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

// The two accounts that sign in. Same ids, emails and passwords as before.
const ACCOUNTS = [
  {
    id: 'u-admin',
    name: 'QueueSmart Admin',
    dob: '1980-01-01',
    email: 'admin@queuesmart.test',
    phone: null,
    passwordHash: demoPasswordHash('Admin#2026', 'queuesmart-admin-seed'),
    role: 'admin',
  },
  {
    id: 'u-patient',
    name: 'Demo Patient',
    dob: '1995-03-14',
    email: 'patient@queuesmart.test',
    phone: '7135550101',
    passwordHash: demoPasswordHash('Patient#2026', 'queuesmart-patient-seed'),
    role: 'user',
  },
];

// Patients registered at the front desk. They have no password (passwordHash
// NULL), so they cannot sign in.
const PATIENTS = [
  ['p01', 'Maria Garcia', '1988-04-12'],
  ['p02', 'James Johnson', '1975-09-30'],
  ['p03', 'Aisha Okafor', '1992-01-22'],
  ['p04', 'Wei Chen', '1969-06-08'],
  ['p05', 'Carlos Lopez', '2001-11-15'],
  ['p06', 'Priya Patel', '1984-03-03'],
  ['p07', 'Noah Kim', '1998-07-19'],
  ['p08', 'Fatima Haddad', '1979-12-01'],
  ['p09', 'Liam Brown', '2004-05-27'],
  ['p10', 'Grace Nguyen', '1990-08-14'],
  ['p11', 'Omar Silva', '1972-02-09'],
  ['p12', 'Sofia Rossi', '1986-10-25'],
].map(([key, name, dob], index) => ({
  id: `u-${key}`,
  name,
  dob,
  email: `${name.toLowerCase().replace(' ', '.')}@queuesmart.test`,
  phone: `713555${String(201 + index).padStart(4, '0')}`,
  passwordHash: null,
  role: 'user',
}));

// Finished visits on fixed dates.
// [date, joined at (office time), patient, service, outcome, minutes]
// minutes: until they were called (seen, no-show), or until they left the
// line (cancelled, removed).
const PAST_VISITS = [
  // The demo patient's own history (GET /history/me).
  ['2026-09-08', '09:10', 'patient', 's4', 'seen', 6],
  ['2026-09-22', '10:30', 'patient', 's1', 'seen', 24],
  ['2026-10-01', '08:45', 'patient', 's3', 'seen', 12],
  ['2026-10-06', '13:15', 'patient', 's7', 'seen', 8],
  ['2026-10-14', '11:00', 'patient', 's1', 'no-show', 30],
  ['2026-10-20', '09:40', 'patient', 's6', 'seen', 35],
  ['2026-10-29', '14:20', 'patient', 's3', 'cancelled', 15],
  ['2026-11-05', '10:05', 'patient', 's10', 'seen', 5],
  ['2026-11-17', '15:30', 'patient', 's2', 'seen', 18],
  ['2026-11-24', '09:00', 'patient', 's4', 'seen', 4],
  // Everyone else.
  ['2026-11-02', '08:30', 'p01', 's1', 'seen', 20],
  ['2026-11-02', '09:15', 'p02', 's3', 'seen', 10],
  ['2026-11-03', '10:00', 'p03', 's4', 'seen', 3],
  ['2026-11-04', '11:20', 'p04', 's7', 'seen', 7],
  ['2026-11-06', '13:45', 'p05', 's2', 'seen', 25],
  ['2026-11-09', '09:05', 'p06', 's6', 'seen', 40],
  ['2026-11-10', '14:10', 'p07', 's1', 'no-show', 28],
  ['2026-11-11', '10:40', 'p08', 's5', 'seen', 9],
  ['2026-11-12', '08:50', 'p09', 's9', 'seen', 14],
  ['2026-11-13', '15:15', 'p10', 's8', 'seen', 22],
  ['2026-11-16', '09:30', 'p11', 's3', 'removed', 20],
  ['2026-11-18', '11:05', 'p12', 's10', 'seen', 4],
  ['2026-11-19', '10:25', 'p01', 's4', 'cancelled', 10],
  ['2026-11-20', '13:00', 'p02', 's1', 'seen', 32],
  ['2026-11-23', '08:40', 'p03', 's9', 'seen', 16],
  ['2026-11-25', '14:35', 'p04', 's2', 'no-show', 21],
  ['2026-11-26', '09:55', 'p05', 's7', 'seen', 5],
  ['2026-11-27', '11:45', 'p06', 's1', 'seen', 19],
  ['2026-11-30', '10:15', 'p07', 's3', 'seen', 11],
  ['2026-12-01', '15:05', 'p08', 's6', 'seen', 38],
  // This week, so the admin report's default range (this month) has rows.
  ['2026-12-01', '09:20', 'p09', 's2', 'seen', 15],
  ['2026-12-01', '10:50', 'p10', 's9', 'seen', 12],
  ['2026-12-01', '13:30', 'p11', 's1', 'seen', 22],
  ['2026-12-02', '08:35', 'p12', 's10', 'seen', 3],
  ['2026-12-02', '09:45', 'p01', 's3', 'seen', 9],
  ['2026-12-02', '11:10', 'p02', 's2', 'seen', 19],
  ['2026-12-02', '14:00', 'p03', 's7', 'no-show', 10],
  ['2026-12-03', '08:55', 'p04', 's9', 'seen', 11],
  ['2026-12-03', '10:20', 'p05', 's1', 'seen', 27],
  ['2026-12-03', '12:40', 'p06', 's4', 'seen', 2],
  ['2026-12-03', '15:10', 'p07', 's6', 'cancelled', 20],
  ['2026-12-03', '16:00', 'p08', 's10', 'seen', 6],
];

// How long a seen visit really takes, per visit type, in minutes. Different
// from expectedDuration on purpose, as in a real office, so the
// history-based wait estimate differs from the default one. Each visit adds
// a small fixed variation (LENGTH_VARIATION) so the rows aren't identical.
const VISIT_LENGTH = { s1: 20, s2: 26, s3: 7, s4: 8, s5: 12, s6: 38, s7: 6, s8: 25, s9: 18, s10: 4 };
const LENGTH_VARIATION = [0, 3, -2, 5, -3, 1, -1, 4];
const visitLength = (serviceId, index) =>
  Math.max(2, VISIT_LENGTH[serviceId] + LENGTH_VARIATION[index % LENGTH_VARIATION.length]);

// Visits that ended earlier today: [patient, service, outcome, minutes].
const FINISHED_TODAY = [
  ['p09', 's1', 'seen', 17],
  ['p10', 's3', 'seen', 8],
  ['p11', 's2', 'no-show', 22],
  ['p12', 's4', 'cancelled', 6],
];

// In line right now: [patient, service, reason, status].
const IN_LINE_NOW = [
  ['p01', 's1', 'Fever and sore throat since Tuesday', 'called'],
  ['p02', 's1', 'Cough for about a week', 'waiting'],
  ['p03', 's1', 'Ear pain, left side', 'waiting'],
  ['p04', 's2', 'Twisted ankle at soccer practice', 'waiting'],
  ['p05', 's3', 'Fasting blood work for annual physical', 'waiting'],
  ['p06', 's3', 'Cholesterol panel', 'waiting'],
  ['p07', 's4', 'Flu shot', 'waiting'],
  ['p08', 's6', 'Sports physical for school', 'waiting'],
  ['p09', 's9', 'Stitch removal, right hand', 'waiting'],
];

const PAST_REASONS = {
  s1: 'Sore throat and fever',
  s2: 'Sprained wrist',
  s3: 'Blood work ordered by provider',
  s4: 'Flu shot',
  s5: 'Blood pressure medication refill',
  s6: 'Annual physical',
  s7: 'Blood pressure follow-up',
  s8: 'Seasonal allergies',
  s9: 'Dressing change',
  s10: 'TB test for new job',
};

// History outcome -> the status its queue entry ends with.
const ENTRY_STATUS = { seen: 'served', 'no-show': 'no-show', cancelled: 'canceled', removed: 'removed' };

const byKey = Object.fromEntries(
  [...ACCOUNTS, ...PATIENTS].map((user) => [user.id.replace(/^u-/, ''), user])
);
const serviceById = Object.fromEntries(SERVICES.map((service) => [service.id, service]));

// The wait a patient was quoted on joining, as a range.
const quotedWait = (service, place) => ({
  low: (place - 1) * service.expectedDuration,
  high: place * service.expectedDuration,
});

const utcDate = (ms) => new Date(ms).toISOString().slice(0, 10);

export function sampleData(now = Date.now()) {
  const queueEntries = [];
  const history = [];
  const notifications = [];
  // Arrival numbers per line, in the order rows are added.
  const nextPosition = {};
  const positionIn = (serviceId) => (nextPosition[serviceId] = (nextPosition[serviceId] ?? 0) + 1);

  function notice(entryId, user, service, type, createdAt, read, place = 1) {
    const text = type === 'called' ? calledMessage(service.name) : joinedMessage(service.name, place, quotedWait(service, place));
    notifications.push({
      id: `n-${entryId.slice(2)}-${type}`,
      userId: user.id,
      entryId,
      serviceId: service.id,
      type,
      ...text,
      channels: user.phone ? ['in-app', 'sms'] : ['in-app'],
      createdAt,
      read,
    });
  }

  // scale < 1 shortens the visit, so today's fit between midnight and now.
  function finishedVisit(id, user, service, outcome, minutes, joinedAt, length, scale = 1) {
    const span = (count) => Math.round(count * scale * MINUTE);
    const calledAt = outcome === 'seen' || outcome === 'no-show' ? joinedAt + span(minutes) : null;
    const leftAt =
      outcome === 'seen'
        ? calledAt + span(length)
        : outcome === 'no-show'
          ? calledAt + span(5)
          : joinedAt + span(minutes);
    const entryId = `e-${id}`;

    queueEntries.push({
      id: entryId,
      userId: user.id,
      serviceId: service.id,
      reason: PAST_REASONS[service.id],
      status: ENTRY_STATUS[outcome],
      priority: 'normal',
      order: positionIn(service.id),
      arrivedAt: joinedAt,
      calledAt,
      leftAt,
    });
    history.push({
      id: `h-${id}`,
      userId: user.id,
      serviceId: service.id,
      serviceName: service.name,
      // The day the visit ended, as the history module records it.
      date: utcDate(leftAt),
      joinedAt,
      calledAt,
      leftAt,
      outcome,
    });
    notice(entryId, user, service, 'joined', joinedAt, true, 2);
    if (calledAt) notice(entryId, user, service, 'called', calledAt, true);
  }

  PAST_VISITS.forEach(([date, time, key, serviceId, outcome, minutes], index) => {
    const joinedAt = Date.parse(`${date}T${time}:00${OFFICE_OFFSET}`);
    const id = `past-${String(index + 1).padStart(2, '0')}`;
    finishedVisit(id, byKey[key], serviceById[serviceId], outcome, minutes, joinedAt, visitLength(serviceId, index));
  });

  // Today's rows fall between midnight UTC (the day GET /stats reads) and
  // now, over at most the last three hours. Right after midnight the window
  // is short, so the visits are shortened to fit (scale).
  const THREE_HOURS = 180 * MINUTE;
  const midnight = Date.parse(`${utcDate(now)}T00:00:00Z`);
  const windowStart = Math.max(midnight, now - THREE_HOURS);
  const scale = (now - windowStart) / THREE_HOURS;
  const step = (now - windowStart) / (FINISHED_TODAY.length + IN_LINE_NOW.length + 1);
  let clock = windowStart;
  const tick = () => Math.round((clock += step));

  FINISHED_TODAY.forEach(([key, serviceId, outcome, minutes], index) => {
    const length = visitLength(serviceId, index);
    finishedVisit(`today-${index + 1}`, byKey[key], serviceById[serviceId], outcome, minutes, tick(), length, scale);
  });

  IN_LINE_NOW.forEach(([key, serviceId, reason, status], index) => {
    const user = byKey[key];
    const service = serviceById[serviceId];
    const entryId = `e-now-${index + 1}`;
    const joinedAt = tick();
    const position = positionIn(serviceId);
    const calledAt = status === 'called' ? Math.round(joinedAt + (now - joinedAt) / 2) : null;

    queueEntries.push({
      id: entryId,
      userId: user.id,
      serviceId,
      reason,
      status,
      priority: 'normal',
      order: position,
      arrivedAt: joinedAt,
      calledAt,
      leftAt: null,
    });
    const place = IN_LINE_NOW.slice(0, index + 1).filter(([, id]) => id === serviceId).length;
    notice(entryId, user, service, 'joined', joinedAt, status === 'called', place);
    if (calledAt) notice(entryId, user, service, 'called', calledAt, false);
  });

  return {
    users: [...ACCOUNTS, ...PATIENTS].map((user) => ({ ...user })),
    services: SERVICES.map((service) => ({ ...service })),
    queueEntries,
    history,
    notifications,
  };
}
