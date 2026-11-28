import { describe, expect, it } from 'vitest';
import {
  DATASETS,
  defaultRange,
  parseReportSpec,
  PRESETS,
  reportMeta,
  runReport,
  sortRows,
} from '../../src/api/services/reportService.js';
import { statsForDate } from '../../src/api/services/statsService.js';
import * as db from '../fakes/db.js';

const NOW = Date.parse('2026-10-31T12:00:00Z');

function patient(id, name) {
  db.insert('users', {
    id,
    name,
    dob: '1990-01-01',
    email: `${id}@example.test`,
    phone: '7135550100',
    passwordHash: null,
    role: 'user',
  });
}

// A finished visit on `date`; `wait` minutes from check-in to being called.
function visit(userId, serviceId, date, outcome, wait = null) {
  const joinedAt = Date.parse(`${date}T14:00:00Z`);
  const calledAt = wait === null ? null : joinedAt + wait * 60_000;
  return db.insert('history', {
    id: db.nextId('h'),
    userId,
    serviceId,
    serviceName: db.find('services', serviceId)?.name ?? 'Old visit type',
    date,
    joinedAt,
    calledAt,
    leftAt: (calledAt ?? joinedAt) + 10 * 60_000,
    outcome,
  });
}

function october() {
  patient('u-ann', 'Ann Lee');
  patient('u-bob', 'Bob Smith');
  visit('u-ann', 's1', '2026-10-05', 'seen', 20);
  visit('u-ann', 's1', '2026-10-12', 'seen', 30);
  visit('u-ann', 's3', '2026-10-12', 'cancelled');
  visit('u-bob', 's1', '2026-10-12', 'no-show');
  visit('u-bob', 's2', '2026-10-20', 'seen', 10);
}

const spec = (body) => parseReportSpec(body, NOW);
const run = (body, options) => runReport(spec(body), { now: NOW, ...options });
const octoberRange = { from: '2026-10-01', to: '2026-10-31' };

describe('parseReportSpec', () => {
  it('fills in the dataset defaults and the last 30 days', () => {
    expect(spec({ dataset: 'visits' })).toEqual({
      dataset: 'visits',
      columns: DATASETS.visits.defaultColumns,
      filters: { from: '2026-10-02', to: '2026-10-31', serviceIds: [], outcomes: [], search: '' },
      sort: DATASETS.visits.defaultSort,
    });
    expect(defaultRange(NOW)).toEqual({ from: '2026-10-02', to: '2026-10-31' });
  });

  it('keeps chosen columns, sort and filters, trimmed and without duplicates', () => {
    expect(
      spec({
        dataset: 'patients',
        columns: ['email', 'email', 'totalVisits'],
        filters: { ...octoberRange, serviceIds: ['s1', 's1'], outcomes: ['seen'], search: '  ann ' },
        sort: [{ column: 'email', dir: 'asc', extra: 'ignored' }],
      })
    ).toEqual({
      dataset: 'patients',
      columns: ['email', 'totalVisits'],
      filters: { ...octoberRange, serviceIds: ['s1'], outcomes: ['seen'], search: 'ann' },
      sort: [{ column: 'email', dir: 'asc' }],
    });
  });

  it('rejects anything outside the whitelists, all at once', () => {
    let error;
    try {
      spec({
        dataset: 'patients',
        columns: ['email', 'passwordHash'],
        filters: { outcomes: ['seen', 'teleported'], serviceIds: 's1', search: 7 },
        sort: [{ column: 'email; DROP TABLE users', dir: 'asc' }],
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toMatchObject({ status: 400, code: 'validation' });
    expect(Object.keys(error.fields).sort()).toEqual([
      'columns',
      'filters.outcomes',
      'filters.search',
      'filters.serviceIds',
      'sort',
    ]);
  });

  it.each([
    [{}, 'dataset'],
    [{ dataset: 'constructor' }, 'dataset'],
    [{ dataset: 'visits', filters: [] }, 'filters'],
    [{ dataset: 'visits', filters: { from: '2026-02-30' } }, 'filters.from'],
    [{ dataset: 'visits', filters: { to: 20261031 } }, 'filters.to'],
    [{ dataset: 'visits', filters: { from: '2026-10-10', to: '2026-10-09' } }, 'filters.to'],
    [{ dataset: 'visits', filters: { from: '2025-01-01', to: '2026-10-31' } }, 'filters.to'],
    [{ dataset: 'visits', filters: { search: 'x'.repeat(101) } }, 'filters.search'],
    [{ dataset: 'visits', filters: { serviceIds: Array.from({ length: 51 }, (_, i) => `s${i}`) } }, 'filters.serviceIds'],
    [{ dataset: 'visits', columns: [] }, 'columns'],
    [{ dataset: 'visits', sort: { column: 'date', dir: 'asc' } }, 'sort'],
    [{ dataset: 'visits', sort: [{ column: 'date', dir: 'up' }] }, 'sort'],
    [
      {
        dataset: 'visits',
        sort: ['date', 'outcome', 'email', 'phone'].map((column) => ({ column, dir: 'asc' })),
      },
      'sort',
    ],
  ])('rejects %j (%s)', (body, field) => {
    expect(() => spec(body)).toThrow(expect.objectContaining({ fields: expect.objectContaining({ [field]: expect.any(String) }) }));
  });

  it('treats a body that is not an object as empty', () => {
    expect(() => spec(null)).toThrow(expect.objectContaining({ fields: { dataset: expect.any(String) } }));
  });

  it('accepts a full year (366 days) but not one day more', () => {
    expect(spec({ dataset: 'daily', filters: { from: '2025-11-01', to: '2026-11-01' } }).filters.from).toBe('2025-11-01');
  });
});

describe('sortRows', () => {
  const rows = [
    { name: 'b', n: 2 },
    { name: 'A', n: null },
    { name: 'c', n: 2 },
    { name: 'a10', n: 1 },
    { name: 'a9', n: 1 },
  ];

  it('sorts by several keys, keeps missing values last and is stable', () => {
    expect(sortRows(rows, [{ column: 'n', dir: 'desc' }]).map((row) => row.name)).toEqual([
      'b',
      'c',
      'a10',
      'a9',
      'A',
    ]);
    expect(
      sortRows(rows, [
        { column: 'n', dir: 'asc' },
        { column: 'name', dir: 'desc' },
      ]).map((row) => row.name)
    ).toEqual(['a10', 'a9', 'c', 'b', 'A']);
    // Text ignores case and reads numbers as numbers.
    expect(sortRows(rows, [{ column: 'name', dir: 'asc' }]).map((row) => row.name)).toEqual([
      'A',
      'a9',
      'a10',
      'b',
      'c',
    ]);
    expect(sortRows([{ n: null }, { n: null }], [{ column: 'n', dir: 'asc' }])).toHaveLength(2);
  });
});

describe('runReport', () => {
  it('visits: one row per visit with the wait, only the chosen columns', async () => {
    october();
    const report = await run({
      dataset: 'visits',
      columns: ['patientName', 'serviceName', 'date', 'waitMinutes', 'outcome'],
      filters: octoberRange,
      sort: [{ column: 'date', dir: 'asc' }, { column: 'patientName', dir: 'asc' }],
    });

    expect(report.columns.map((column) => column.label)).toEqual([
      'Patient',
      'Visit type',
      'Date',
      'Wait (min)',
      'Outcome',
    ]);
    expect(report.rows).toEqual([
      { patientName: 'Ann Lee', serviceName: 'Sick Visit', date: '2026-10-05', waitMinutes: 20, outcome: 'seen' },
      // Ties keep check-out order: the cancellation left at 14:10, the visit at 14:40.
      { patientName: 'Ann Lee', serviceName: 'Lab Work', date: '2026-10-12', waitMinutes: null, outcome: 'cancelled' },
      { patientName: 'Ann Lee', serviceName: 'Sick Visit', date: '2026-10-12', waitMinutes: 30, outcome: 'seen' },
      { patientName: 'Bob Smith', serviceName: 'Sick Visit', date: '2026-10-12', waitMinutes: null, outcome: 'no-show' },
      { patientName: 'Bob Smith', serviceName: 'Minor Injury', date: '2026-10-20', waitMinutes: 10, outcome: 'seen' },
    ]);
    expect(report).toMatchObject({ title: 'Visits report', total: 5, truncated: false, generatedAt: NOW });
  });

  it('patients: participation history per patient', async () => {
    october();
    const report = await run({
      dataset: 'patients',
      columns: DATASETS.patients.columns.map((column) => column.key),
      filters: octoberRange,
    });

    expect(report.rows).toEqual([
      {
        patientName: 'Ann Lee',
        email: 'u-ann@example.test',
        phone: '7135550100',
        totalVisits: 3,
        served: 2,
        noShows: 0,
        cancelled: 1,
        removed: 0,
        avgWaitMinutes: 25,
        firstVisit: '2026-10-05',
        lastVisit: '2026-10-12',
        servicesUsed: 'Lab Work, Sick Visit',
      },
      {
        patientName: 'Bob Smith',
        email: 'u-bob@example.test',
        phone: '7135550100',
        totalVisits: 2,
        served: 1,
        noShows: 1,
        cancelled: 0,
        removed: 0,
        avgWaitMinutes: 10,
        firstVisit: '2026-10-12',
        lastVisit: '2026-10-20',
        servicesUsed: 'Minor Injury, Sick Visit',
      },
    ]);
  });

  it('services: details, waiting now, activity, and deleted visit types from history', async () => {
    october();
    visit('u-bob', 's-gone', '2026-10-15', 'seen', 40);
    const report = await run({
      dataset: 'services',
      columns: DATASETS.services.columns.map((column) => column.key),
      filters: octoberRange,
      sort: [{ column: 'serviceName', dir: 'asc' }],
    });

    const sick = report.rows.find((row) => row.serviceName === 'Sick Visit');
    expect(sick).toMatchObject({
      status: 'open',
      priority: 'medium',
      expectedDuration: 15,
      totalVisits: 3,
      uniquePatients: 2,
      served: 2,
      noShows: 1,
      avgWaitMinutes: 25,
      maxWaitMinutes: 30,
      noShowRate: 33.3,
    });
    expect(sick.currentlyWaiting).toBeGreaterThan(0);

    expect(report.rows.find((row) => row.serviceName === 'Old visit type')).toMatchObject({
      status: 'deleted',
      priority: null,
      currentlyWaiting: null,
      totalVisits: 1,
      maxWaitMinutes: 40,
    });

    // A visit type nobody used in the range still shows, with empty averages.
    const unused = report.rows.find((row) => row.totalVisits === 0);
    expect(unused).toMatchObject({ avgWaitMinutes: null, maxWaitMinutes: null, noShowRate: null });
  });

  it('services: a closed line, and the service and search filters', async () => {
    october();
    db.update('services', 's2', { isOpen: false });

    const picked = await run({ dataset: 'services', filters: { ...octoberRange, serviceIds: ['s2'] } });
    expect(picked.rows).toEqual([expect.objectContaining({ serviceName: 'Minor Injury', status: 'closed' })]);

    // Search keeps visit types whose name matches or that the matching patient used.
    const bob = await run({
      dataset: 'services',
      columns: ['serviceName', 'totalVisits'],
      filters: { ...octoberRange, search: 'smith' },
      sort: [{ column: 'serviceName', dir: 'asc' }],
    });
    expect(bob.rows).toEqual([
      { serviceName: 'Minor Injury', totalVisits: 1 },
      { serviceName: 'Sick Visit', totalVisits: 1 },
    ]);

    const lab = await run({ dataset: 'services', columns: ['serviceName'], filters: { ...octoberRange, search: 'lab' } });
    expect(lab.rows).toEqual([{ serviceName: 'Lab Work' }]);
  });

  it('daily: every day in the range, with the busiest visit type', async () => {
    october();
    const report = await run({
      dataset: 'daily',
      columns: DATASETS.daily.columns.map((column) => column.key),
      filters: { from: '2026-10-11', to: '2026-10-13' },
    });

    expect(report.rows).toEqual([
      expect.objectContaining({ date: '2026-10-11', weekday: 'Sun', totalVisits: 0, avgWaitMinutes: null, busiestService: null }),
      {
        date: '2026-10-12',
        weekday: 'Mon',
        totalVisits: 3,
        uniquePatients: 2,
        served: 1,
        noShows: 1,
        cancelled: 1,
        removed: 0,
        avgWaitMinutes: 30,
        busiestService: 'Sick Visit',
      },
      expect.objectContaining({ date: '2026-10-13', totalVisits: 0 }),
    ]);
  });

  it('daily: ties for busiest go to the name that sorts first', async () => {
    october();
    const report = await run({ dataset: 'daily', columns: ['busiestService'], filters: { from: '2026-10-12', to: '2026-10-12' } });
    // 2 Sick Visit vs 1 Lab Work; add a second Lab Work to tie.
    expect(report.rows[0].busiestService).toBe('Sick Visit');
    visit('u-bob', 's3', '2026-10-12', 'seen', 5);
    const tied = await run({ dataset: 'daily', columns: ['busiestService'], filters: { from: '2026-10-12', to: '2026-10-12' } });
    expect(tied.rows[0].busiestService).toBe('Lab Work');
  });

  it('filters by outcome and visit type in the query, and by search after', async () => {
    october();
    const seen = await run({ dataset: 'visits', filters: { ...octoberRange, outcomes: ['seen'], serviceIds: ['s1'] } });
    expect(seen.total).toBe(2);

    const byEmail = await run({ dataset: 'visits', filters: { ...octoberRange, search: 'U-BOB@' } });
    expect(byEmail.total).toBe(2);
    expect(byEmail.summary.uniquePatients).toBe(1);
  });

  it('summary matches the dashboard statistics for the same day', async () => {
    october();
    const report = await run({ dataset: 'visits', filters: { from: '2026-10-12', to: '2026-10-12' } });
    const { totals } = await statsForDate('2026-10-12');

    expect(report.summary).toEqual({
      from: '2026-10-12',
      to: '2026-10-12',
      totalVisits: 3,
      uniquePatients: 2,
      served: totals.served,
      noShows: totals.noShows,
      cancelled: totals.cancelled,
      removed: totals.removed,
      averageWaitMinutes: totals.averageWaitMinutes,
    });
  });

  it('cuts the rows for a preview but counts everything', async () => {
    october();
    const report = await run({ dataset: 'visits', filters: octoberRange }, { limit: 2 });
    expect(report.rows).toHaveLength(2);
    expect(report).toMatchObject({ total: 5, truncated: true });
    expect(report.summary.totalVisits).toBe(5);
  });

  it('an empty range has zero counts and no averages', async () => {
    const report = await run({ dataset: 'patients', filters: { from: '2020-01-01', to: '2020-01-31' } });
    expect(report.rows).toEqual([]);
    expect(report.summary).toMatchObject({ totalVisits: 0, uniquePatients: 0, served: 0, averageWaitMinutes: null });
  });

  it('a visit whose account has no profile name still shows', async () => {
    db.insert('users', { id: 'u-bare', email: 'bare@example.test', role: 'user' });
    visit('u-bare', 's1', '2026-10-05', 'removed');
    const report = await run({ dataset: 'visits', columns: ['patientName', 'email', 'phone'], filters: octoberRange });
    expect(report.rows).toEqual([{ patientName: null, email: 'bare@example.test', phone: null }]);
  });
});

describe('reportMeta', () => {
  it('lists datasets, ready-to-run presets and the filter choices', async () => {
    visit('u-patient', 's-gone', '2026-10-15', 'seen', 5);
    const meta = await reportMeta(NOW);

    expect(meta.datasets.map((dataset) => dataset.key)).toEqual(['visits', 'patients', 'services', 'daily']);
    expect(meta.datasets[0]).not.toHaveProperty('build');
    expect(meta.presets.map((preset) => preset.id)).toEqual(PRESETS.map((preset) => preset.id));
    for (const preset of meta.presets) {
      // Every preset passes the same checks as a request.
      expect(spec(preset.spec)).toEqual(preset.spec);
    }
    expect(meta.filters.outcomes).toEqual(['seen', 'no-show', 'cancelled', 'removed']);
    expect(meta.filters.services).toContainEqual({ id: 's1', name: 'Sick Visit', deleted: false });
    expect(meta.filters.services).toContainEqual({ id: 's-gone', name: 'Old visit type', deleted: true });
    expect(meta.filters.services.filter((service) => service.id === 's1')).toHaveLength(1);
    expect(meta.limits).toEqual({ maxRangeDays: 366, maxSortKeys: 3, previewLimit: 500, defaultRangeDays: 30 });
  });

  it('every preset runs', async () => {
    october();
    const meta = await reportMeta(NOW);
    for (const preset of meta.presets) {
      const report = await runReport(spec(preset.spec), { now: NOW });
      expect(report.dataset).toBe(preset.dataset);
    }
  });
});
