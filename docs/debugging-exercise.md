# Build 8 Debugging Exercise

## Bug investigated

The first waitlist expiry implementation could not pass a freed seat to the next person. In the focused test, A remained `waiting` after the offer was tested instead of becoming `expired` and B becoming `offered`.

## How I reproduced it

1. Created an in-memory tier with 1 seat sold.
2. Joined A and B to the waitlist.
3. Freed the seat and called `offerNext`.
4. Advanced the controllable clock beyond the offer deadline.
5. Called `offerNext` again.

## Debugging method

I compared the repository state before and after each call, then traced `expireOffers`, `reserveSeats`, and `updateWaitlistEntry`.

The tier needed a free seat before `offerNext` could reserve a held seat for a waitlist entry. The test setup also needed to model that a seat was freed; otherwise `offerNext` correctly stopped because the tier was still full.

## Fix

- `expireOffers` now marks an overdue offered entry as `expired`.
- `offerNext` expires old offers before reserving a newly available seat.
- It prevents another offer while an active offer already holds the seat.
- The test now frees the seat, then verifies A expires and B receives the next offer.

## Evidence

The focused [test/build8.test.js](test/build8.test.js) waitlist test passes. The seat remains held while an offer is active, and a new active offer is created only after the previous timed offer expires.
