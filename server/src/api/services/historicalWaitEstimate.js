import * as historyRepo from '../../database/repositories/historyRepo.js';
import { waitRange } from './waitEstimate.js';

// Use recent completed visits when enough valid observations are available.
const HISTORY_LIMIT = 20;
const MIN_HISTORY_SAMPLES = 3;

// Estimate a patient's wait using historical service durations when possible.
export async function estimateHistoricalWait(service, peopleAhead) {
  if (!service.isOpen || peopleAhead === 0) {
    return null;
  }

  const visits = await historyRepo.listRecentServedByService(
    service.id,
    HISTORY_LIMIT
  );

  const durations = visits
    .filter(
      (visit) =>
        visit.calledAt != null &&
        visit.leftAt != null &&
        Number.isFinite(Number(visit.calledAt)) &&
        Number.isFinite(Number(visit.leftAt)) &&
        Number(visit.leftAt) > Number(visit.calledAt)
    )
    .map(
      (visit) => Number(visit.leftAt) - Number(visit.calledAt)
    );

  let minutesEach = service.expectedDuration;

  if (durations.length >= MIN_HISTORY_SAMPLES) {
    const averageMilliseconds =
      durations.reduce((total, duration) => total + duration, 0) /
      durations.length;

    minutesEach = Math.max(1, Math.round(averageMilliseconds / 60000));
  }

  return waitRange(peopleAhead, minutesEach);
}
