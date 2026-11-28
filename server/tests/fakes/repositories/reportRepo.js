import * as db from '../db.js';

// Test stand-in for src/database/repositories/reportRepo.js.

function withPatient(row) {
  const user = db.find('users', row.userId);
  return {
    ...row,
    patientName: user?.name ?? null,
    email: user?.email ?? null,
    phone: user?.phone ?? null,
  };
}

export async function listVisits({ from, to, serviceIds = [], outcomes = [] }) {
  return db
    .all('history')
    .filter((row) => row.date >= from && row.date <= to)
    .filter((row) => !serviceIds.length || serviceIds.includes(row.serviceId))
    .filter((row) => !outcomes.length || outcomes.includes(row.outcome))
    // Like the real query's JOIN: a visit whose account is gone is dropped.
    .filter((row) => db.find('users', row.userId))
    .sort((a, b) => a.leftAt - b.leftAt || a.id.localeCompare(b.id))
    .map(withPatient);
}

export async function listHistoryServices() {
  const names = new Map();
  for (const row of db.all('history')) names.set(row.serviceId, row.serviceName);
  return [...names]
    .map(([serviceId, serviceName]) => ({ serviceId, serviceName }))
    .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
}
