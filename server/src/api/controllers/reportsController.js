import { validationError } from '../errors.js';
import { buildReport } from '../services/reportsService.js';
import { today } from '../services/statsService.js';
import { isIsoDate } from '../validation/rules.js';

// GET /reports?from=YYYY-MM-DD&to=YYYY-MM-DD&serviceId=...
export async function report(req, res) {
  const from = req.query.from ?? today();
  const to = req.query.to ?? today();
  const serviceId = req.query.serviceId ?? null;
  const fields = {};

  if (typeof from !== 'string' || !isIsoDate(from)) {
    fields.from = 'Use a real date as YYYY-MM-DD.';
  }
  if (typeof to !== 'string' || !isIsoDate(to)) {
    fields.to = 'Use a real date as YYYY-MM-DD.';
  }
  if (typeof from === 'string' && typeof to === 'string' && from > to) {
    fields.to = 'End date must be on or after the start date.';
  }
  if (serviceId !== null && (typeof serviceId !== 'string' || serviceId.length > 40)) {
    fields.serviceId = 'Use a valid visit type.';
  }
  if (Object.keys(fields).length) throw validationError(fields);

  res.json(await buildReport(from, to, serviceId));
}