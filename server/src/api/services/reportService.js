import * as queueRepo from '../../database/repositories/queueRepo.js';
import * as reportRepo from '../../database/repositories/reportRepo.js';
import * as servicesRepo from '../../database/repositories/servicesRepo.js';
import { validationError } from '../errors.js';
import { isIsoDate } from '../validation/rules.js';
import { summarize, today } from './statsService.js';

/**
 * Admin reports (final project: Reporting Module). A report is a spec:
 *
 *   { dataset, columns, filters: { from, to, serviceIds, outcomes, search }, sort }
 *
 * The admin builds one on the Reports screen or starts from a preset. The
 * visits come from visit_history (one row per finished visit), are grouped
 * per dataset, sorted, and cut down to the chosen columns. Counts and the
 * average wait use the dashboard's own summarize(), so a report and
 * GET /stats always agree. Days are UTC dates, like the rest of the app.
 *
 * Column and sort names only ever come from the whitelists below, and filter
 * values only reach SQL as bound parameters (reportRepo.js).
 */

export const OUTCOMES = ['seen', 'no-show', 'cancelled', 'removed'];
export const MAX_RANGE_DAYS = 366;
export const MAX_SORT_KEYS = 3;
export const MAX_SERVICE_FILTERS = 50;
export const SEARCH_MAX = 100;
export const PREVIEW_LIMIT = 500;
export const DEFAULT_RANGE_DAYS = 30;

const DAY = 86_400_000;
const MINUTE = 60_000;

// type tells the screen and the exports how to show a value:
// text | number | date (YYYY-MM-DD) | datetime (ms since 1970) | percent
const col = (key, label, type = 'text') => ({ key, label, type });

// ---------- building rows ----------

// Minutes from check-in to being called, for a visit that was seen.
function waitOf(visit) {
  return visit.outcome === 'seen' && visit.calledAt && visit.joinedAt
    ? Math.round((visit.calledAt - visit.joinedAt) / MINUTE)
    : null;
}

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

function counts(visits) {
  const { served, noShows, cancelled, removed, averageWaitMinutes } = summarize(visits);
  return {
    totalVisits: visits.length,
    served,
    noShows,
    cancelled,
    removed,
    avgWaitMinutes: averageWaitMinutes,
  };
}

const uniqueCount = (values) => new Set(values).size;

function maxOrNull(values) {
  const present = values.filter((value) => value !== null);
  return present.length ? Math.max(...present) : null;
}

const rate = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

// Every YYYY-MM-DD from `from` to `to`, inclusive.
function daysBetween(from, to) {
  const days = [];
  for (let at = Date.parse(`${from}T00:00:00Z`); at <= Date.parse(`${to}T00:00:00Z`); at += DAY) {
    days.push(new Date(at).toISOString().slice(0, 10));
  }
  return days;
}

const weekdayOf = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });

// The visit type with the most visits; ties go to the name that sorts first.
function busiestOf(visits) {
  const tally = [...groupBy(visits, (visit) => visit.serviceName)].map(([name, list]) => [
    name,
    list.length,
  ]);
  tally.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return tally[0]?.[0] ?? null;
}

function visitRows(visits) {
  return visits.map((visit) => ({
    patientName: visit.patientName,
    email: visit.email,
    phone: visit.phone,
    serviceName: visit.serviceName,
    date: visit.date,
    joinedAt: visit.joinedAt,
    calledAt: visit.calledAt,
    leftAt: visit.leftAt,
    waitMinutes: waitOf(visit),
    outcome: visit.outcome,
  }));
}

function patientRows(visits) {
  return [...groupBy(visits, (visit) => visit.userId).values()].map((list) => {
    const dates = list.map((visit) => visit.date).sort();
    return {
      patientName: list[0].patientName,
      email: list[0].email,
      phone: list[0].phone,
      ...counts(list),
      firstVisit: dates[0],
      lastVisit: dates.at(-1),
      servicesUsed: [...new Set(list.map((visit) => visit.serviceName))].sort().join(', '),
    };
  });
}

// Live visit types (with their details and who is waiting now) plus any
// that only exist in history because they were deleted since.
async function serviceRows(visits, { filters }) {
  const byService = groupBy(visits, (visit) => visit.serviceId);
  const search = filters.search.toLowerCase();
  const wanted = (id, name) =>
    (!filters.serviceIds.length || filters.serviceIds.includes(id)) &&
    (!search || name.toLowerCase().includes(search) || byService.has(id));

  const row = (list) => ({
    ...counts(list),
    maxWaitMinutes: maxOrNull(list.map(waitOf)),
    noShowRate: rate(list.filter((visit) => visit.outcome === 'no-show').length, list.length),
    uniquePatients: uniqueCount(list.map((visit) => visit.userId)),
  });

  const live = (await servicesRepo.list()).filter((service) => wanted(service.id, service.name));
  const rows = await Promise.all(
    live.map(async (service) => ({
      serviceName: service.name,
      status: service.isOpen ? 'open' : 'closed',
      priority: service.priority,
      expectedDuration: service.expectedDuration,
      capacity: service.capacity,
      currentlyWaiting: (await queueRepo.listWaiting(service.id)).length,
      ...row(byService.get(service.id) ?? []),
    }))
  );

  const liveIds = new Set(live.map((service) => service.id));
  for (const [id, list] of byService) {
    if (liveIds.has(id)) continue;
    rows.push({
      serviceName: list.at(-1).serviceName,
      status: 'deleted',
      priority: null,
      expectedDuration: null,
      capacity: null,
      currentlyWaiting: null,
      ...row(list),
    });
  }
  return rows;
}

function dailyRows(visits, { filters }) {
  const byDay = groupBy(visits, (visit) => visit.date);
  return daysBetween(filters.from, filters.to).map((date) => {
    const list = byDay.get(date) ?? [];
    return {
      date,
      weekday: weekdayOf(date),
      ...counts(list),
      uniquePatients: uniqueCount(list.map((visit) => visit.userId)),
      busiestService: busiestOf(list),
    };
  });
}

// ---------- datasets and presets ----------

export const DATASETS = {
  visits: {
    label: 'Visits',
    description: 'One row per finished visit: who came, for what, when, how long they waited and how it ended.',
    columns: [
      col('patientName', 'Patient'),
      col('email', 'Email'),
      col('phone', 'Phone'),
      col('serviceName', 'Visit type'),
      col('date', 'Date', 'date'),
      col('joinedAt', 'Checked in', 'datetime'),
      col('calledAt', 'Called', 'datetime'),
      col('leftAt', 'Left', 'datetime'),
      col('waitMinutes', 'Wait (min)', 'number'),
      col('outcome', 'Outcome'),
    ],
    defaultColumns: ['patientName', 'serviceName', 'date', 'joinedAt', 'waitMinutes', 'outcome'],
    defaultSort: [{ column: 'leftAt', dir: 'desc' }],
    build: visitRows,
  },
  patients: {
    label: 'Patients',
    description: 'One row per patient: how often they used the line and how their visits ended.',
    columns: [
      col('patientName', 'Patient'),
      col('email', 'Email'),
      col('phone', 'Phone'),
      col('totalVisits', 'Visits', 'number'),
      col('served', 'Seen', 'number'),
      col('noShows', 'No-shows', 'number'),
      col('cancelled', 'Cancelled', 'number'),
      col('removed', 'Removed', 'number'),
      col('avgWaitMinutes', 'Avg wait (min)', 'number'),
      col('firstVisit', 'First visit', 'date'),
      col('lastVisit', 'Last visit', 'date'),
      col('servicesUsed', 'Visit types used'),
    ],
    defaultColumns: [
      'patientName',
      'email',
      'totalVisits',
      'served',
      'noShows',
      'cancelled',
      'avgWaitMinutes',
      'lastVisit',
    ],
    defaultSort: [
      { column: 'totalVisits', dir: 'desc' },
      { column: 'patientName', dir: 'asc' },
    ],
    build: patientRows,
  },
  services: {
    label: 'Visit types',
    description: 'One row per visit type: its settings, who is waiting now, and how its line was used.',
    columns: [
      col('serviceName', 'Visit type'),
      col('status', 'Line'),
      col('priority', 'Urgency'),
      col('expectedDuration', 'Visit length (min)', 'number'),
      col('capacity', 'Daily capacity', 'number'),
      col('currentlyWaiting', 'Waiting now', 'number'),
      col('totalVisits', 'Visits', 'number'),
      col('uniquePatients', 'Patients', 'number'),
      col('served', 'Seen', 'number'),
      col('noShows', 'No-shows', 'number'),
      col('cancelled', 'Cancelled', 'number'),
      col('removed', 'Removed', 'number'),
      col('avgWaitMinutes', 'Avg wait (min)', 'number'),
      col('maxWaitMinutes', 'Longest wait (min)', 'number'),
      col('noShowRate', 'No-show rate', 'percent'),
    ],
    defaultColumns: [
      'serviceName',
      'status',
      'priority',
      'currentlyWaiting',
      'totalVisits',
      'served',
      'noShows',
      'avgWaitMinutes',
      'noShowRate',
    ],
    defaultSort: [{ column: 'totalVisits', dir: 'desc' }],
    build: serviceRows,
  },
  daily: {
    label: 'Daily usage',
    description: 'One row per day in the range: how many were seen, how long they waited, and the busiest visit type.',
    columns: [
      col('date', 'Date', 'date'),
      col('weekday', 'Day'),
      col('totalVisits', 'Visits', 'number'),
      col('uniquePatients', 'Patients', 'number'),
      col('served', 'Seen', 'number'),
      col('noShows', 'No-shows', 'number'),
      col('cancelled', 'Cancelled', 'number'),
      col('removed', 'Removed', 'number'),
      col('avgWaitMinutes', 'Avg wait (min)', 'number'),
      col('busiestService', 'Busiest visit type'),
    ],
    defaultColumns: [
      'date',
      'weekday',
      'totalVisits',
      'served',
      'noShows',
      'cancelled',
      'avgWaitMinutes',
      'busiestService',
    ],
    defaultSort: [{ column: 'date', dir: 'asc' }],
    build: dailyRows,
  },
};

// One click each on the Reports screen, one per rubric bullet. The dates are
// filled in (last 30 days) when the screen asks for /reports/meta.
export const PRESETS = [
  {
    id: 'patient-participation',
    label: 'Patient participation',
    description: 'Every patient and their queue history: visits, outcomes and average wait.',
    dataset: 'patients',
  },
  {
    id: 'service-activity',
    label: 'Visit type activity',
    description: 'Each visit type: its settings, who is waiting now and how its line was used.',
    dataset: 'services',
  },
  {
    id: 'usage-statistics',
    label: 'Queue usage statistics',
    description: 'Day by day: patients seen, no-shows and average wait.',
    dataset: 'daily',
  },
];

// ---------- the request ----------

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function shiftDate(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function defaultRange(now = Date.now()) {
  const to = today(now);
  return { from: shiftDate(to, -(DEFAULT_RANGE_DAYS - 1)), to };
}

// An array of distinct strings, or an error message.
function stringList(value, { max, allowed, label }) {
  if (value === undefined) return { list: [] };
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    return { error: `Send ${label} as a list of text values.` };
  }
  const list = [...new Set(value)];
  if (list.length > max) return { error: `Choose up to ${max} ${label}.` };
  if (allowed) {
    const unknown = list.find((item) => !allowed.includes(item));
    if (unknown !== undefined) return { error: `Unknown ${label.replace(/s$/, '')}: ${unknown}.` };
  }
  return { list };
}

/**
 * Checks a report spec from the request body and fills in the defaults.
 * Returns a clean spec or throws a 400 listing every problem, keyed like
 * the fields: dataset, columns, sort, filters.from, filters.outcomes, ...
 */
export function parseReportSpec(body, now = Date.now()) {
  const errors = {};
  const input = isPlainObject(body) ? body : {};

  const definition = Object.hasOwn(DATASETS, input.dataset) ? DATASETS[input.dataset] : null;
  if (!definition) errors.dataset = `Choose one of: ${Object.keys(DATASETS).join(', ')}.`;
  const keys = definition?.columns.map((column) => column.key) ?? [];

  // Filters
  if (input.filters !== undefined && !isPlainObject(input.filters)) {
    errors.filters = 'Send the filters as an object.';
  }
  const filters = isPlainObject(input.filters) ? input.filters : {};
  const range = defaultRange(now);
  const from = filters.from ?? range.from;
  const to = filters.to ?? range.to;
  const fromOk = typeof from === 'string' && isIsoDate(from);
  const toOk = typeof to === 'string' && isIsoDate(to);
  if (!fromOk) errors['filters.from'] = 'Use a real date as YYYY-MM-DD.';
  if (!toOk) errors['filters.to'] = 'Use a real date as YYYY-MM-DD.';
  if (fromOk && toOk) {
    const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
    if (days < 1) errors['filters.to'] = 'The end date must be on or after the start date.';
    else if (days > MAX_RANGE_DAYS) {
      errors['filters.to'] = `Choose a range of ${MAX_RANGE_DAYS} days or fewer.`;
    }
  }

  const services = stringList(filters.serviceIds, {
    max: MAX_SERVICE_FILTERS,
    label: 'visit types',
  });
  if (services.error) errors['filters.serviceIds'] = services.error;

  const outcomes = stringList(filters.outcomes, { max: OUTCOMES.length, allowed: OUTCOMES, label: 'outcomes' });
  if (outcomes.error) errors['filters.outcomes'] = outcomes.error;

  let search = filters.search ?? '';
  if (typeof search !== 'string') errors['filters.search'] = 'Must be text.';
  else if (search.trim().length > SEARCH_MAX) {
    errors['filters.search'] = `Keep it to ${SEARCH_MAX} characters or fewer.`;
  } else search = search.trim();

  // Columns (only checked once the dataset is known)
  let columns = definition?.defaultColumns ?? [];
  if (definition && input.columns !== undefined) {
    const chosen = stringList(input.columns, { max: keys.length, allowed: keys, label: 'columns' });
    if (chosen.error) errors.columns = chosen.error;
    else if (!chosen.list.length) errors.columns = 'Choose at least one column.';
    else columns = chosen.list;
  }

  // Sort
  let sort = definition?.defaultSort ?? [];
  if (definition && input.sort !== undefined) {
    const valid =
      Array.isArray(input.sort) &&
      input.sort.every(
        (key) => isPlainObject(key) && keys.includes(key.column) && ['asc', 'desc'].includes(key.dir)
      );
    if (!valid) errors.sort = 'Sort by known columns, each "asc" or "desc".';
    else if (input.sort.length > MAX_SORT_KEYS) errors.sort = `Sort by up to ${MAX_SORT_KEYS} columns.`;
    else sort = input.sort.map(({ column, dir }) => ({ column, dir }));
  }

  if (Object.keys(errors).length) throw validationError(errors);

  return {
    dataset: input.dataset,
    columns,
    filters: { from, to, serviceIds: services.list, outcomes: outcomes.list, search },
    sort,
  };
}

// ---------- running a report ----------

// Missing values always go last, whichever way the column is sorted.
function compareValues(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en', { sensitivity: 'base', numeric: true });
}

export function sortRows(rows, sort) {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((x, y) => {
      for (const { column, dir } of sort) {
        const a = x.row[column] ?? null;
        const b = y.row[column] ?? null;
        if (a === null && b === null) continue;
        if (a === null) return 1;
        if (b === null) return -1;
        const order = compareValues(a, b);
        if (order) return dir === 'desc' ? -order : order;
      }
      return x.index - y.index; // stable
    })
    .map(({ row }) => row);
}

function matchesSearch(search) {
  if (!search) return () => true;
  const wanted = search.toLowerCase();
  return (visit) =>
    [visit.patientName, visit.email, visit.serviceName].some((value) =>
      value?.toLowerCase().includes(wanted)
    );
}

function summaryOf(visits, { from, to }) {
  return {
    from,
    to,
    totalVisits: visits.length,
    uniquePatients: uniqueCount(visits.map((visit) => visit.userId)),
    ...summarize(visits),
  };
}

/**
 * Runs a spec from parseReportSpec. `limit` cuts the rows (the on-screen
 * preview); `total` and `summary` always cover the whole result.
 */
export async function runReport(spec, { limit = Infinity, now = Date.now() } = {}) {
  const definition = DATASETS[spec.dataset];
  const { from, to, serviceIds, outcomes, search } = spec.filters;

  const visits = (await reportRepo.listVisits({ from, to, serviceIds, outcomes })).filter(
    matchesSearch(search)
  );
  const all = sortRows(await definition.build(visits, spec), spec.sort);
  const rows = all
    .slice(0, limit)
    .map((row) => Object.fromEntries(spec.columns.map((key) => [key, row[key] ?? null])));

  return {
    title: `${definition.label} report`,
    dataset: spec.dataset,
    filters: spec.filters,
    sort: spec.sort,
    columns: spec.columns.map((key) => definition.columns.find((column) => column.key === key)),
    rows,
    total: all.length,
    truncated: rows.length < all.length,
    summary: summaryOf(visits, spec.filters),
    generatedAt: now,
  };
}

/**
 * What the Reports screen needs to build its form: the datasets and their
 * columns, the presets as ready-to-run specs, and the filter choices
 * (visit types, including deleted ones that still have history).
 */
export async function reportMeta(now = Date.now()) {
  const range = defaultRange(now);
  const filters = { ...range, serviceIds: [], outcomes: [], search: '' };

  const live = await servicesRepo.list();
  const liveIds = new Set(live.map((service) => service.id));
  const deleted = (await reportRepo.listHistoryServices()).filter(
    (service) => !liveIds.has(service.serviceId)
  );

  return {
    datasets: Object.entries(DATASETS).map(([key, definition]) => ({
      key,
      label: definition.label,
      description: definition.description,
      columns: definition.columns,
      defaultColumns: definition.defaultColumns,
      defaultSort: definition.defaultSort,
    })),
    presets: PRESETS.map((preset) => ({
      ...preset,
      spec: {
        dataset: preset.dataset,
        columns: DATASETS[preset.dataset].defaultColumns,
        filters,
        sort: DATASETS[preset.dataset].defaultSort,
      },
    })),
    filters: {
      outcomes: OUTCOMES,
      services: [
        ...live.map((service) => ({ id: service.id, name: service.name, deleted: false })),
        ...deleted.map((service) => ({ id: service.serviceId, name: service.serviceName, deleted: true })),
      ],
    },
    limits: {
      maxRangeDays: MAX_RANGE_DAYS,
      maxSortKeys: MAX_SORT_KEYS,
      previewLimit: PREVIEW_LIMIT,
      defaultRangeDays: DEFAULT_RANGE_DAYS,
    },
  };
}
