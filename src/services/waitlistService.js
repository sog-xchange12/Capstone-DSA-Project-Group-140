import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';

export function createWaitlistService({ repository, seatService, clock = { now: () => new Date() } }) {
  async function getOwnOffers(actorId) {
    return repository.listWaitlistForUser(actorId);
  }

  return {
    async join(actorId, input) {
      const tierId = String(input?.tierId ?? '').trim();
      if (!tierId) throw new DomainError('VALIDATION', 'tierId is required');
      const tier = await repository.findTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (tier.sold < tier.capacity) throw new DomainError('NOT_SOLD_OUT', 'Only sold-out tiers have waitlists');

      const existing = await repository.findWaitlistEntryForUser(tierId, actorId);
      if (existing) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }

      const entry = await repository.insertWaitlistEntry({
        id: newId(),
        tierId,
        userId: actorId,
        status: 'waiting',
        joinedAt: clock.now().toISOString(),
      });
      return entry;
    },

    async accept(actorId, entryId) {
      const entry = await repository.findWaitlistEntry(String(entryId));
      if (!entry) throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
      if (entry.userId !== actorId) throw new DomainError('FORBIDDEN', 'Only the attendee with the offer can accept it');
      if (entry.status !== 'offered') throw new DomainError('OFFER_EXPIRED', 'This waitlist offer is no longer active');
      if (new Date(entry.expiresAt).getTime() <= clock.now().getTime()) {
        await repository.updateWaitlistEntry({ ...entry, status: 'expired' });
        await repository.releaseSeats(entry.tierId, 1);
        await seatService.offerNext(entry.tierId);
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer expired');
      }
      await repository.updateWaitlistEntry({ ...entry, status: 'accepted' });
      return { ...entry, status: 'accepted' };
    },

    async listMine(actorId) {
      return getOwnOffers(actorId);
    },
  };
}
