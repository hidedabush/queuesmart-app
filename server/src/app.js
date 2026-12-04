import cors from 'cors';
import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { errorHandler, notFoundHandler } from './api/middleware/errors.js';
import { authRoutes } from './api/routes/authRoutes.js';
import { historyRoutes } from './api/routes/historyRoutes.js';
import {
    patientQueueRoutes,
    patientServiceQueueRoutes,
    servicesRoutes,
    staffQueueRoutes,
    staffServiceQueueRoutes,
    statsRoutes,
} from './api/routes/index.js';
import { notificationRoutes } from './api/routes/notificationRoutes.js';
import { reportsRoutes } from './api/routes/reportsRoutes.js';

// The Expo web build (npm run build:web in the project root writes it here).
const WEB_BUILD = fileURLToPath(new URL('../../dist/', import.meta.url));

/**
 * Deployment: when the web build exists, this server hands out the website
 * as well as the API, so one address (and one tunnel) serves both. The
 * website's pages (/login, /admin/...) never share a path with an API route.
 * A browser asking for a page the server has no file for gets index.html and
 * the app's router picks the screen; API clients still get the JSON 404.
 */
function serveWebApp(app, dir = WEB_BUILD) {
  if (!existsSync(`${dir}index.html`)) return;
  app.use(express.static(dir));
  app.use((req, res, next) => {
    const wantsPage = req.method === 'GET' && req.headers.accept?.includes('text/html');
    if (!wantsPage) return next();
    res.sendFile('index.html', { root: dir });
  });
}

/**
 * The "Back-end / API [Application]" box. Built by a function so the tests
 * can load it with supertest without opening a port.
 */
export function createApp() {
  const app = express();

  // The Expo web build runs on a different port, so it needs CORS.
  app.use(cors());
  app.use(express.json({ limit: '20kb' }));

  app.get('/health', (req, res) => res.json({ ok: true }));
  app.use('/auth', authRoutes);
  app.use('/services', servicesRoutes);
  app.use('/services', patientServiceQueueRoutes);
  app.use('/services', staffServiceQueueRoutes);
  app.use('/stats', statsRoutes);
  app.use('/reports', reportsRoutes);
  // Staff routes come after the patient ones so /queue/me is never read as
  // an entry id.
  app.use('/queue', patientQueueRoutes);
  app.use('/queue', staffQueueRoutes);
  app.use('/history', historyRoutes);
  app.use('/notifications', notificationRoutes);

  serveWebApp(app);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
