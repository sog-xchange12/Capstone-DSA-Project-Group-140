export function createSeatService({
  repository,
  clock = { now: () => new Date() },
  offerTimeMs = 15 * 60 * 1000,
}) {
  async function expireOffers(tierId) {
    const entries = await repository.listWaitlistEntriesForTier(tierId);
    const nowMs = clock.now().getTime();
    for (const entry of entries) {
      if (entry.status === 'offered' && new Date(entry.expiresAt).getTime() <= nowMs) {
        await repository.updateWaitlistEntry({ ...entry, status: 'expired', offeredAt: entry.offeredAt, expiresAt: entry.expiresAt });
        await repository.releaseSeats(tierId, 1);
      }
    }
  }

  return {
    expireOffers,
    async offerNext(tierId, quantity = 1) {
      for (let seat = 0; seat < quantity; seat += 1) {
        await expireOffers(tierId);
        const tier = await repository.findTier(tierId);
        if (!tier || tier.sold >= tier.capacity) break;
        const activeEntries = await repository.listWaitlistEntriesForTier(tierId);
        if (activeEntries.some((entry) => entry.status === 'offered')) break;
        if (!(await repository.reserveSeats(tierId, 1))) break;

        const waiting = await repository.listWaitlistForTier(tierId);
        if (waiting.length === 0) {
          await repository.releaseSeats(tierId, 1);
          break;
        }

        const entry = waiting[0];
        const offeredAt = clock.now();
        const expiresAt = new Date(offeredAt.getTime() + offerTimeMs);
        await repository.updateWaitlistEntry({
          ...entry,
          status: 'offered',
          offeredAt: offeredAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
        });
      }
    },
  };
}
