import { DomainError } from '../domain/errors.js';

export function createCheckinService({ repository, qrSecret, now = () => new Date() }) {
  return {
    async createForBooking(actorId, reference) {
      const booking = await repository.findBookingByReference(String(reference).toUpperCase());
      if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
      if (booking.userId !== actorId) throw new DomainError('FORBIDDEN', 'Only the person who made this booking can use it');
      if (booking.status !== 'paid') throw new DomainError('INVALID_STATE', 'Only paid bookings have a usable QR code');
      const { createQrCode } = await import('../lib/qrCode.js');
      return { code: createQrCode({ reference: booking.reference, eventId: booking.eventId }, qrSecret) };
    },

    async scan(actorId, code) {
      const { verifyQrCode } = await import('../lib/qrCode.js');
      const claims = verifyQrCode(code, qrSecret);
      if (!claims) throw new DomainError('INVALID_QR', 'This QR code is forged or invalid');

      const booking = await repository.findBookingByReference(claims.reference);
      if (!booking || booking.eventId !== claims.eventId) {
        throw new DomainError('INVALID_QR', 'This QR code is forged or invalid');
      }
      if (booking.status === 'cancelled' || booking.status === 'refunded') {
        throw new DomainError('INVALID_QR', 'This booking is cancelled or refunded');
      }
      if (booking.status !== 'paid') {
        if (booking.status === 'checked_in') {
          throw new DomainError('DUPLICATE_CHECKIN', 'This ticket was already scanned', {
            firstScannedAt: await repository.findCheckin(claims.reference),
          });
        }
        throw new DomainError('INVALID_STATE', 'This booking cannot be checked in');
      }

      const scannedAt = now().toISOString();
      const checkedIn = { ...booking, status: 'checked_in', checkedInAt: scannedAt };
      if (!(await repository.checkInBookingCompareAndSet(claims.reference, 'paid', checkedIn))) {
        const first = await repository.findCheckin(claims.reference);
        throw new DomainError('DUPLICATE_CHECKIN', 'This ticket was already scanned', { firstScannedAt: first?.scannedAt });
      }
      const checkin = await repository.recordCheckin({ reference: claims.reference, scannedAt, staffId: actorId });
      return { status: 'checked_in', reference: booking.reference, quantity: booking.quantity, scannedAt: checkin.scannedAt };
    },
  };
}
