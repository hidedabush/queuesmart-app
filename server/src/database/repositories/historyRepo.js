import { nextId, query } from '../mysql.js';

// visit_history. The admin dashboard's daily statistics read it; the
// history module writes a row every time a patient leaves a line and reads a
// patient's own rows for GET /history/me.

export function listByDate(date) {
  return query('SELECT * FROM visit_history WHERE date = ?', [date]);
}

export function listReportRows(from, to, serviceId) {
  const serviceFilter = serviceId ? ' AND h.serviceId = ?' : '';
  const params = serviceId ? [from, to, serviceId] : [from, to];

  return query(
    `SELECT h.id, h.userId, c.email, p.fullName AS customerName,
            h.serviceId, h.serviceName, h.date, h.joinedAt, h.calledAt,
            h.leftAt, h.outcome
     FROM visit_history h
     JOIN user_credentials c ON c.id = h.userId
     JOIN user_profiles p ON p.email = c.email
     WHERE h.date BETWEEN ? AND ?${serviceFilter}
     ORDER BY h.leftAt DESC`,
    params
  );
}

// Every row for one patient, newest first.
export function listByUser(userId) {
  return query('SELECT * FROM visit_history WHERE userId = ? ORDER BY leftAt DESC', [userId]);
}

// Recent completed visits for one service, newest first.
export function listRecentServedByService(serviceId, limit = 20) {
  return query(
    `SELECT calledAt, leftAt
     FROM visit_history
     WHERE serviceId = ?
       AND outcome = 'seen'
       AND calledAt IS NOT NULL
       AND leftAt > calledAt
     ORDER BY leftAt DESC
     LIMIT ?`,
    [serviceId, limit]
  );
}

export async function insert(row) {
  const history = { ...row, id: nextId('h') };
  await query('INSERT INTO visit_history SET ?', [history]);
  return history;
}
