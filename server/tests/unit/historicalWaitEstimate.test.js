import { describe, expect, it } from 'vitest';
import { estimateHistoricalWait } from '../../src/api/services/historicalWaitEstimate.js';
import * as db from '../fakes/db.js';

const openService = {
  id: 's1',
  isOpen: true,
  expectedDuration: 15,
};

// Remove the seeded history for this service so each test controls its data.
function clearServiceHistory(serviceId) {
  db.all('history')
    .filter((row) => row.serviceId === serviceId)
    .forEach((row) => db.remove('history', row.id));
}

// Add a completed visit with a specified service duration.
function addServedVisit(id, serviceId, durationMinutes) {
  const leftAt = Date.now();
  const calledAt = leftAt - durationMinutes * 60_000;

  db.insert('history', {
    id,
    serviceId,
    calledAt,
    leftAt,
    outcome: 'seen',
  });
}

describe('historical wait estimation', () => {
  it('uses the average duration of recent completed visits', async () => {
    clearServiceHistory('s1');
    addServedVisit('h-test-1', 's1', 10);
    addServedVisit('h-test-2', 's1', 20);
    addServedVisit('h-test-3', 's1', 30);

    await expect(estimateHistoricalWait(openService, 2)).resolves.toEqual({
      low: 40,
      high: 52,
    });
  });

  it('falls back to the configured duration with fewer than three visits', async () => {
    clearServiceHistory('s1');
    addServedVisit('h-test-1', 's1', 10);
    addServedVisit('h-test-2', 's1', 20);

    await expect(estimateHistoricalWait(openService, 2)).resolves.toEqual({
      low: 30,
      high: 39,
    });
  });

  it('ignores visits from other services', async () => {
    clearServiceHistory('s1');
    addServedVisit('h-test-1', 's1', 10);
    addServedVisit('h-test-2', 's1', 20);
    addServedVisit('h-test-3', 's2', 60);

    await expect(estimateHistoricalWait(openService, 2)).resolves.toEqual({
      low: 30,
      high: 39,
    });
  });

  it('returns null when the service is closed or nobody is ahead', async () => {
    await expect(
      estimateHistoricalWait({ ...openService, isOpen: false }, 2)
    ).resolves.toBeNull();

    await expect(estimateHistoricalWait(openService, 0)).resolves.toBeNull();
  });

  it('ignores invalid visit durations', async () => {
    clearServiceHistory('s1');

    db.insert('history', {
      id: 'h-invalid-1',
      serviceId: 's1',
      calledAt: 2000,
      leftAt: 1000,
      outcome: 'seen',
    });

    db.insert('history', {
      id: 'h-invalid-2',
      serviceId: 's1',
      calledAt: null,
      leftAt: 3000,
      outcome: 'seen',
    });

    addServedVisit('h-test-1', 's1', 10);
    addServedVisit('h-test-2', 's1', 20);

    await expect(estimateHistoricalWait(openService, 2)).resolves.toEqual({
      low: 30,
      high: 39,
    });
  });

  it('accepts numeric-string timestamps', async () => {
    clearServiceHistory('s1');

    db.insert('history', {
      id: 'h-string-1',
      serviceId: 's1',
      calledAt: '1000000',
      leftAt: '1600000',
      outcome: 'seen',
    });

    db.insert('history', {
      id: 'h-string-2',
      serviceId: 's1',
      calledAt: '2000000',
      leftAt: '3200000',
      outcome: 'seen',
    });

    db.insert('history', {
      id: 'h-string-3',
      serviceId: 's1',
      calledAt: '3000000',
      leftAt: '4800000',
      outcome: 'seen',
    });

    await expect(estimateHistoricalWait(openService, 2)).resolves.toEqual({
      low: 40,
      high: 52,
    });
  });
});