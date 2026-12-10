import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { DomainError } from '../src/domain/errors.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSeatService } from '../src/services/seatService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { createMaintenance } from '../src/jobs/maintenance.js';

const DAY = 24 * 60 * 60 * 1000;

describe('Build 8 refund policy', () => {
  const now = new Date('2026-10-01T12:00:00Z');

  it('uses exact boundaries and whole cents', () => {
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 7 * DAY).toISOString(), now }), 10001);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + (7 * DAY - 1)).toISOString(), now }), 5000);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 2 * DAY).toISOString(), now }), 5000);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + (2 * DAY - 1)).toISOString(), now }), 0);
  });

  it('rejects an event that has started', () => {
    assert.throws(
      () => calculateRefund({ amountCents: 100, startsAt: now.toISOString(), now }),
      (error) => error instanceof DomainError && error.code === 'EVENT_STARTED',
    );
  });
});

describe('Build 8 waitlist and maintenance', () => {
  it('rejects waitlist joins when seats remain or the attendee already joined', async () => {
    const repository = createMemoryRepository();
    await repository.insertTier({
      id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 100, capacity: 2, sold: 1,
    });
    const seatService = createSeatService({ repository });
    const waitlist = createWaitlistService({ repository, seatService });

    await assert.rejects(
      () => waitlist.join('a', { tierId: 'tier-1' }),
      (error) => error instanceof DomainError && error.code === 'NOT_SOLD_OUT',
    );

    await repository.updateTier({ id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 100, capacity: 2, sold: 2 });
    await waitlist.join('a', { tierId: 'tier-1' });
    await assert.rejects(
      () => waitlist.join('a', { tierId: 'tier-1' }),
      (error) => error instanceof DomainError && error.code === 'ALREADY_ON_WAITLIST',
    );
  });

  it('rejects acceptance after a waitlist offer deadline', async () => {
    let current = new Date('2026-10-01T12:00:00Z');
    const clock = { now: () => new Date(current) };
    const repository = createMemoryRepository();
    await repository.insertTier({
      id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 100, capacity: 1, sold: 1,
    });
    const seatService = createSeatService({ repository, clock, offerTimeMs: 1000 });
    const waitlist = createWaitlistService({ repository, seatService, clock });
    await waitlist.join('a', { tierId: 'tier-1' });
    await repository.releaseSeats('tier-1', 1);
    await seatService.offerNext('tier-1');
    const offer = (await repository.listWaitlistEntriesForTier('tier-1'))[0];

    current = new Date(current.getTime() + 1001);
    await assert.rejects(
      () => waitlist.accept('a', offer.id),
      (error) => error instanceof DomainError && error.code === 'OFFER_EXPIRED',
    );
  });

  it('offers in order and passes an expired offer to the next person', async () => {
    let current = new Date('2026-10-01T12:00:00Z');
    const clock = { now: () => new Date(current) };
    const repository = createMemoryRepository();
    await repository.insertTier({
      id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 100, capacity: 1, sold: 1,
    });
    const seatService = createSeatService({ repository, clock, offerTimeMs: 1000 });
    const waitlist = createWaitlistService({ repository, seatService, clock });

    await waitlist.join('a', { tierId: 'tier-1' });
    await waitlist.join('b', { tierId: 'tier-1' });
    await repository.releaseSeats('tier-1', 1);
    await seatService.offerNext('tier-1');

    let entries = await repository.listWaitlistEntriesForTier('tier-1');
    assert.equal(entries.find((entry) => entry.userId === 'a').status, 'offered');

    current = new Date(current.getTime() + 1001);
    await seatService.offerNext('tier-1');
    entries = await repository.listWaitlistEntriesForTier('tier-1');
    assert.equal(entries.find((entry) => entry.userId === 'a').status, 'expired');
    assert.equal(entries.find((entry) => entry.userId === 'b').status, 'offered');
  });

  it('expires a pending hold once and releases the seats', async () => {
    let current = new Date('2026-10-01T12:00:00Z');
    const clock = { now: () => new Date(current) };
    const repository = createMemoryRepository();
    await repository.insertTier({
      id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 100, capacity: 3, sold: 2,
    });
    await repository.insertBooking({
      id: 'booking-1',
      reference: 'REF1',
      userId: 'a',
      eventId: 'event-1',
      tierId: 'tier-1',
      quantity: 2,
      amountCents: 200,
      status: 'pending',
      createdAt: new Date(current.getTime() - 16 * 60 * 1000).toISOString(),
    });
    const seatService = createSeatService({ repository, clock });
    const maintenance = createMaintenance({ repository, seatService, clock, holdTimeMs: 15 * 60 * 1000 });

    const first = await maintenance.run();
    const second = await maintenance.run();
    assert.deepEqual(first.expired, ['REF1']);
    assert.deepEqual(second.expired, []);
    assert.equal((await repository.findTier('tier-1')).sold, 0);
  });

  it('does not change a paid booking when maintenance runs', async () => {
    const current = new Date('2026-10-01T12:00:00Z');
    const clock = { now: () => new Date(current) };
    const repository = createMemoryRepository();
    await repository.insertTier({
      id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 100, capacity: 2, sold: 1,
    });
    await repository.insertBooking({
      id: 'booking-1',
      reference: 'REF1',
      userId: 'a',
      eventId: 'event-1',
      tierId: 'tier-1',
      quantity: 1,
      amountCents: 100,
      status: 'paid',
      createdAt: new Date(current.getTime() - 16 * 60 * 1000).toISOString(),
      paidAt: current.toISOString(),
    });
    const seatService = createSeatService({ repository, clock });
    const maintenance = createMaintenance({ repository, seatService, clock, holdTimeMs: 15 * 60 * 1000 });

    assert.deepEqual((await maintenance.run()).expired, []);
    assert.equal((await repository.findBookingByReference('REF1')).status, 'paid');
  });
});
