import * as db from '../db.js';

// Test stand-in for src/database/repositories/historyRepo.js.

export async function listByDate(date) {
  return db.all('history').filter((row) => row.date === date);
}

export async function listReportRows(from, to, serviceId) {
  return db
    .all('history')
    .filter((row) => row.date >= from && row.date <= to && (!serviceId || row.serviceId === serviceId))
    .sort((a, b) => b.leftAt - a.leftAt)
    .map((row) => {
      const customer = db.find('users', row.userId);
      return {
        ...row,
        email: customer?.email ?? '',
        customerName: customer?.name ?? 'Unknown customer',
      };
    });
}

// Every row for one patient, newest first.
export async function listByUser(userId) {
  return db
    .all('history')
    .filter((row) => row.userId === userId)
    .sort((a, b) => b.leftAt - a.leftAt);
}

// Recent completed visits for one service, newest first.
export async function listRecentServedByService(serviceId, limit = 20) {
  return db
    .all('history')
    .filter(
      (row) =>
        row.serviceId === serviceId &&
        row.outcome === 'seen' &&
        row.calledAt != null &&
        row.leftAt > row.calledAt
    )
    .sort((a, b) => b.leftAt - a.leftAt)
    .slice(0, limit);
}

export async function insert(row) {
  return db.insert('history', { ...row, id: db.nextId('h') });
}
