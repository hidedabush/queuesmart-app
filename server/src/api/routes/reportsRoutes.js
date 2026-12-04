import { Router } from 'express';
import * as reports from '../controllers/reportsController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const reportsRoutes = Router().get('/', requireAuth, requireRole('admin'), reports.report);