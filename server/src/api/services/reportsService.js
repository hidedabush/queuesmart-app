import * as historyRepo from '../../database/repositories/historyRepo.js';
import * as queueRepo from '../../database/repositories/queueRepo.js';
import * as servicesRepo from '../../database/repositories/servicesRepo.js';

function summarize(rows) {
  const count = (outcome) => rows.filter((row) => row.outcome === outcome).length;
  const servedRows = rows.filter((row) => row.outcome === 'seen');
  const waits = servedRows
    .filter((row) => row.calledAt && row.joinedAt)
    .map((row) => (row.calledAt - row.joinedAt) / 60_000);

  return {
    usersServed: new Set(servedRows.map((row) => row.userId)).size,
    served: servedRows.length,
    noShows: count('no-show'),
    cancelled: count('cancelled'),
    removed: count('removed'),
    averageWaitMinutes: waits.length
      ? Math.round(waits.reduce((sum, minutes) => sum + minutes, 0) / waits.length)
      : null,
  };
}

export async function buildReport(from, to, serviceId = null) {
  const rows = await historyRepo.listReportRows(from, to, serviceId);
  const allServices = await servicesRepo.list();
  const selectedServices = allServices.filter((service) => !serviceId || service.id === serviceId);
  const services = await Promise.all(selectedServices.map(async (service) => ({
    serviceId: service.id,
    name: service.name,
    description: service.description,
    expectedDuration: service.expectedDuration,
    priority: service.priority,
    capacity: service.capacity,
    currentlyWaiting: (await queueRepo.listWaiting(service.id)).length,
    ...summarize(rows.filter((row) => row.serviceId === service.id)),
  })));

  return {
    filters: { from, to, serviceId },
    services,
    totals: {
      currentlyWaiting: services.reduce((sum, service) => sum + service.currentlyWaiting, 0),
      ...summarize(rows),
    },
    participation: rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      customerName: row.customerName,
      email: row.email,
      serviceId: row.serviceId,
      serviceName: row.serviceName,
      date: row.date,
      joinedAt: row.joinedAt,
      calledAt: row.calledAt,
      leftAt: row.leftAt,
      outcome: row.outcome,
    })),
  };
}