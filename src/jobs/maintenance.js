export function createMaintenance({
  repository,
  seatService,
  clock = { now: () => new Date() },
  holdTimeMs = 15 * 60 * 1000,
}) {
  return {
    async run() {
      const now = clock.now();
      const expired = [];
      for (const booking of await repository.listPendingBookings()) {
        const ageMs = now.getTime() - new Date(booking.createdAt).getTime();
        if (ageMs >= holdTimeMs) {
          const cancelled = { ...booking, status: 'cancelled', cancelledAt: now.toISOString() };
          if (await repository.cancelBookingCompareAndSet(booking.reference, 'pending', cancelled)) {
            if (await repository.releaseSeats(booking.tierId, booking.quantity)) {
              await seatService.offerNext(booking.tierId, booking.quantity);
            }
            expired.push(booking.reference);
          }
        }
      }
      return { expired };
    },
  };
}
