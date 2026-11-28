import { query } from '../mysql.js';

// Read-only queries for the admin reports (GET/POST /reports/*). Reports read
// visit_history, joined to the patient's account and profile, and never write.
// Every value from the request is a bound parameter; mysql2 expands an array
// bound to IN (?) into a list.

const SELECT_VISIT = `
  SELECT h.id, h.userId, h.serviceId, h.serviceName, h.date,
         h.joinedAt, h.calledAt, h.leftAt, h.outcome,
         p.fullName AS patientName, c.email, p.phone
  FROM visit_history h
  JOIN user_credentials c ON c.id = h.userId
  LEFT JOIN user_profiles p ON p.email = c.email`;

// Finished visits whose day is inside [from, to], optionally only some visit
// types and outcomes. Uses ix_history_date.
export function listVisits({ from, to, serviceIds = [], outcomes = [] }) {
  const where = ['h.date BETWEEN ? AND ?'];
  const params = [from, to];
  if (serviceIds.length) {
    where.push('h.serviceId IN (?)');
    params.push(serviceIds);
  }
  if (outcomes.length) {
    where.push('h.outcome IN (?)');
    params.push(outcomes);
  }
  return query(`${SELECT_VISIT} WHERE ${where.join(' AND ')} ORDER BY h.leftAt, h.id`, params);
}

// Every visit type that appears in history, including ones deleted since
// (history keeps a copy of the name). Used for the report filter list.
export function listHistoryServices() {
  return query(
    `SELECT serviceId, MAX(serviceName) AS serviceName
     FROM visit_history GROUP BY serviceId ORDER BY serviceName`
  );
}
