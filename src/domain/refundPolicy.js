import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a whole non-negative number');
  }

  const start = new Date(startsAt);
  const current = new Date(now);
  if (Number.isNaN(start.getTime()) || Number.isNaN(current.getTime())) {
    throw new DomainError('VALIDATION', 'Refund dates must be valid');
  }
  if (start.getTime() <= current.getTime()) {
    throw new DomainError('EVENT_STARTED', 'Refunds are unavailable after the event starts');
  }

  const remainingMs = start.getTime() - current.getTime();
  let fraction;
  if (remainingMs >= 7 * DAY_MS) fraction = 1;
  else if (remainingMs >= 2 * DAY_MS) fraction = 0.5;
  else fraction = 0;

  return Math.floor(amountCents * fraction);
}

export default calculateRefund;
