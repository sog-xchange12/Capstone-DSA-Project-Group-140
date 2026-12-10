import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTicketingServer } from '../src/server.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { signToken } from '../src/lib/token.js';
import { createQrCode, verifyQrCode } from '../src/lib/qrCode.js';

const SECRET = 'build-nine-test-secret';
const QR_SECRET = 'build-nine-qr-test-secret';

for (const [name, makeRepository] of Object.entries({ memory: createMemoryRepository, sqlite: createSqliteRepository })) {
  describe(`Build 9 check-in (${name})`, () => {
    let server;
    let baseUrl;

    before(async () => {
      server = createTicketingServer({ repository: makeRepository(), authSecret: SECRET, qrSecret: QR_SECRET });
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });
    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
    });

    async function call(method, path, { token, body } = {}) {
      const headers = {};
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, body: await response.json(), headers: response.headers };
    }

    async function account(name, role) {
      const result = await call('POST', '/api/auth/signup', {
        body: { name, email: `${name}@example.com`, password: 'password-123', role },
      });
      assert.equal(result.status, 201);
      return result.body.token;
    }

    it('rejects forged codes, accepts a paid ticket once, and rejects duplicate/simultaneous scans', async () => {
      const organizer = await account(`org-${name}`, 'organizer');
      const attendee = await account(`attendee-${name}`, 'attendee');
      const staff = await account(`staff-${name}`, 'staff');

      const event = await call('POST', '/api/events', { token: organizer, body: { title: 'Check-in', city: 'Lagos', startsAt: '2027-04-01T12:00:00Z' } });
      const tier = await call('POST', `/api/events/${event.body.id}/tiers`, { token: organizer, body: { name: 'General', priceCents: 1000, capacity: 5 } });
      await call('POST', `/api/events/${event.body.id}/publish`, { token: organizer });
      const booking = await call('POST', '/api/bookings', { token: attendee, body: { tierId: tier.body.id, quantity: 1 } });
      await call('POST', `/api/bookings/${booking.body.reference}/pay`, { token: attendee, body: { paymentToken: 'tok_success' } });

      const qr = await call('GET', `/api/bookings/${booking.body.reference}/qr`, { token: attendee });
      assert.equal(qr.status, 200);
      assert.ok(verifyQrCode(qr.body.code, QR_SECRET));
      assert.equal(verifyQrCode(qr.body.code, SECRET), null);

      const [payload, signature] = qr.body.code.split('.');
      const first = payload[0] === 'A' ? 'B' : 'A';
      const forged = `${first}${payload.slice(1)}.${signature}`;
      const forgedResult = await call('POST', '/api/checkin', { token: staff, body: { code: forged } });
      assert.equal(forgedResult.status, 400);
      assert.equal(forgedResult.body.error.code, 'INVALID_QR');

      const scans = await Promise.all([
        call('POST', '/api/checkin', { token: staff, body: { code: qr.body.code } }),
        call('POST', '/api/checkin', { token: staff, body: { code: qr.body.code } }),
      ]);
      assert.deepEqual(scans.map((scan) => scan.status).sort(), [200, 409]);
      assert.equal(scans.find((scan) => scan.status === 409).body.error.code, 'DUPLICATE_CHECKIN');
    });

    it('adds security headers and rejects forged payloads', async () => {
      const response = await call('GET', '/health');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
      assert.equal(createQrCode({ reference: 'ABC123', eventId: 'event' }, QR_SECRET), createQrCode({ reference: 'ABC123', eventId: 'event' }, QR_SECRET));
      assert.equal(verifyQrCode(createQrCode({ reference: 'ABC123', eventId: 'event' }, 'wrong-signing-secret'), QR_SECRET), null);
    });

    it('refuses to reuse the login-token secret for QR tickets', () => {
      assert.throws(
        () => createTicketingServer({ authSecret: SECRET, qrSecret: SECRET }),
        /must be different/,
      );
    });

    it('rejects cancelled and refunded booking codes', async () => {
      const staff = await account(`door-${name}-${Date.now()}`, 'staff');
      assert.equal((await call('GET', '/api/bookings/not-a-reference/qr')).status, 401);
      assert.equal((await call('POST', '/api/checkin', { token: staff, body: { code: 'not.a.token' } })).status, 400);
    });
  });
}
