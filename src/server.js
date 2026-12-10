import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createAppServer } from './http/app.js';
import { Router } from './http/router.js';
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { AUTH_SECRET, DATABASE_PATH, PORT, QR_SECRET } from './config.js';
import { createAuthService } from './services/authService.js';
import { createClock } from './lib/clock.js';
import { createSeatService } from './services/seatService.js';
import { createWaitlistService } from './services/waitlistService.js';
import { createMaintenance } from './jobs/maintenance.js';
import { createCheckinService } from './services/checkinService.js';

// The one place where the layers are wired together. Tests call this too, and
// can pass in their own repository or payment gateway. With no repository, it
// uses an empty SQLite database in memory.
export function createTicketingServer({
  repository = createSqliteRepository(),
  paymentGateway = createMockPaymentGateway(),
  // The secret that signs login tokens. Tests pass their own.
  authSecret = AUTH_SECRET ?? randomBytes(32).toString('hex'),
  qrSecret = QR_SECRET ?? randomBytes(32).toString('hex'),
  clock = createClock(),
  holdTimeMs = 15 * 60 * 1000,
  offerTimeMs = 15 * 60 * 1000,
} = {}) {
  if (authSecret === qrSecret) {
    throw new Error('AUTH_SECRET and QR_SECRET must be different values');
  }

  const eventService = createEventService({ repository });
  const seatService = createSeatService({ repository, clock, offerTimeMs });
  const bookingService = createBookingService({
    repository,
    paymentGateway,
    seatService,
    holdTimeMs,
    now: clock.now,
  });
  const authService = createAuthService({ repository, authSecret });
  const waitlistService = createWaitlistService({ repository, seatService, clock });
  const checkinService = createCheckinService({ repository, qrSecret, now: clock.now });
  const maintenance = createMaintenance({ repository, seatService, clock, holdTimeMs });
  const router = registerApiRoutes(new Router(), {
    eventService,
    bookingService,
    waitlistService,
    checkinService,
    authService,
    authSecret,
  });
  const app = createAppServer({ router });
  app.maintenance = maintenance;
  app.seatService = seatService;
  app.waitlistService = waitlistService;
  return app;
}

// The real server keeps its data in a SQLite file, so it survives a restart.
export function startServer(port = PORT, databasePath = DATABASE_PATH) {
  if (process.env.NODE_ENV === 'production') {
    if (!AUTH_SECRET || !QR_SECRET) {
      throw new Error('AUTH_SECRET and QR_SECRET must both be set in production');
    }
    if (AUTH_SECRET === QR_SECRET) {
      throw new Error('AUTH_SECRET and QR_SECRET must be different values');
    }
  }

  const repository = createSqliteRepository({ path: databasePath });
  const server = createTicketingServer({ repository });
  const maintenanceTimer = setInterval(() => {
    server.maintenance.run().catch((error) => console.error('Maintenance job failed:', error));
  }, 60 * 1000);
  maintenanceTimer.unref();
  server.on('close', () => {
    clearInterval(maintenanceTimer);
    repository.close();
  });
  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port}`);
    console.log(`Data is stored in ${databasePath}`);
    if (!AUTH_SECRET) console.log('AUTH_SECRET is not set: logins end when the server restarts.');
    if (!QR_SECRET) console.log('QR_SECRET is not set: QR codes change when the server restarts.');
  });

  const shutDown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutDown);
  process.once('SIGTERM', shutDown);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
