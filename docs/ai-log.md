# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: Build 1 prompt (docs/build-1.md)
- **What I asked:** Create the terminal domain core, linked-list waitlist queue, ticket inventory rules, demo, benchmark, and package scripts.
- **What came back:** Domain error and id utilities, a FIFO linked-list queue, a store for events/tiers/bookings, and runnable demo and benchmark scripts.
- **What was wrong (or "nothing"):** The implementation was reviewed by running the demo and benchmark. The demo covers sold-out, refused, waitlisted, cancelled, and next-in-line behavior; the benchmark demonstrates the lookup complexity difference.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Add merge sort, event search/filter/sort rules, S02-S06 coverage, and the Node test runner.
- **What came back:** Pure sorting and search functions, domain tests, stable sorting behavior, and an `npm test` script.
- **What was wrong (or "nothing"):** Reviewed the tests and confirmed that filtering/sorting does not mutate input. S04 acceptance criteria were incomplete in the source document and have now been written explicitly.

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

## Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** The Build 4 prompt: an in-memory repository, event and booking services, a mock payment gateway, the API routes, `docs/api-examples.md` and API tests that start the real server.
- **What came back:** `src/repositories/memory.js`, `src/services/eventService.js`, `src/services/bookingService.js`, `src/lib/mockPaymentGateway.js`, `src/http/routes.js`, wiring in `src/server.js`, an error-code-to-status map in `src/http/app.js`, `docs/api-examples.md` and `test/api.test.js`.
- **What was wrong (or "nothing"):** In the Build 3 code, every DomainError came back as 400, so `SOLD_OUT` and `NOT_FOUND` would have had the wrong status; added one code-to-status map in `app.js`. The validation helpers lived privately inside `inventory.js`, so reusing them meant moving them to `src/domain/validation.js` rather than copying. Known gap left on purpose: two bookings at the same moment can both take the last seat (Build 5). *(My own review: add what you find when you read the code.)*
- **Rules I was unsure about:** whether `venue` is required (kept optional, as in Build 2); whether a stranger paying someone else's booking should get 403 or 404 (chose 403 `FORBIDDEN`); added `unpublish`, `GET /api/events/:id` and `GET /api/bookings/:reference`, which the prompt did not list but S04 and the curl examples need.

## Build 5

### Prompt 1: move to SQLite and reproduce the problem (docs/build-5.md)
- **What I asked:** `src/db/schema.sql` and `src/db/connection.js` on `node:sqlite`, a SQLite repository with the same methods as `memory.js`, `scripts/seed.js`, and `scripts/oversell-demo.js` firing 50 bookings at the last seat with `Promise.all`.
- **What came back:** The schema (users, events, ticket_tiers, bookings with PRIMARY KEY, FOREIGN KEY, UNIQUE and CHECK, including `CHECK (sold >= 0 AND sold <= capacity)`), `src/repositories/sqlite.js` with prepared `?` statements, the seed and oversell scripts, and `seed`/`oversell` in `package.json`.
- **What was wrong (or "nothing"):** The CHECK on `sold` did **not** catch the bug: every racing request saved `sold = 9 + 1 = 10`, so the column looked right while 50 bookings existed for 1 seat (a lost update). The demo had to count rows in `bookings`, not just read `sold`. SQLite also ignores FOREIGN KEY unless `PRAGMA foreign_keys = ON` is set on every connection. There is no signup yet, so bookings would fail their FOREIGN KEY on `users`; the repository inserts a bare user row the first time an id is seen (`INSERT OR IGNORE`).
- **Rules I was unsure about:** whether `users` should exist before Build 7 (kept it, with name, email and role empty for now).

### Prompt 2: fix it
- **What I asked:** Reserve seats with one atomic UPDATE and use the changed-row count; add `test/oversell.test.js`; show the demo before and after.
- **What came back:** `reserveSeats` and `releaseSeats` in both repositories, `bookingService.book` using `reserveSeats` instead of read-check-write, `cancel` using `releaseSeats`, and the oversell test. Demo before: 50 succeeded, 59 bookings for 10 seats. After: 1 succeeded, 49 `SOLD_OUT`, 10 bookings for 10 seats.
- **Why a lock variable or a second check does not work:** A second check reads the same stale number, because every request can read before any of them writes; checking twice only makes the gap smaller, not gone. A lock variable lives in one Node process, so a second server process (or a script writing to the same database) never sees it, and a forgotten unlock after an error blocks every later booking.
- **What was wrong (or "nothing"):** If saving the booking failed after the seat was taken, the seat stayed taken forever; added a `releaseSeats` in a `catch`. I checked that the test fails without the fix by putting the Build 4 lines back: all 4 oversell tests failed, then passed again with the fix. Known gap for Build 8: two cancel requests at the same moment could both pass the status check (refunds must release seats exactly once).

## Build 6

### Prompt 1: Build 6 prompt (docs/build-6.md)
- **What I asked:** Connect the event discovery, event details, ticket selection, checkout and payment experience to the backend, including searching, filtering, sorting and booking validation.
- **What came back:** The event browsing and booking frontend, including event cards, search and filters, event details, ticket selection, checkout and mock payment.
- **What was wrong (or "nothing"):** During browser testing, I verified that event search, city and price filters, sorting, ticket selection, quantity limits, checkout, payment decline and successful mock payment worked. The test suite passed all 194 tests.

## Build 7

### Prompt 1: Build 7 prompt (docs/build-7.md)
- **What I asked:** Implement secure signup and login, password hashing, signed tokens, role-based access, booking and event ownership checks, and connect the frontend to the real API.
- **What came back:** Password and token utilities, authentication services and guards, protected API routes, frontend signup and login pages, My Tickets, Organizer Dashboard, and a fetch-based API client.
- **What was wrong (or "nothing"):** The homepage expected each event to contain a `tiers` array, but the real API returned event summaries with `minPriceCents` and `seatsLeft`. This caused a JavaScript error, so I corrected the homepage to use the actual API response. The My Tickets page also referenced the wrong JavaScript filename, which caused a 404; I corrected the script path. I verified signup, login, event publishing, booking, payment and ticket display in the browser. All 194 tests passed.
- **Rules I was unsure about:** The AI prompt says another attendee accessing someone else's booking should receive `NOT_FOUND`, while S13 says `FORBIDDEN`. I followed S13 and used `FORBIDDEN`. The prompt also mentions `src/routes/auth.js`, but the project implements authentication routes in `src/http/routes.js`.

## Build 8

### Prompt 1: Build 8 prompt (docs/build-8.md)
- **What I asked:** Implement the refund policy, paid and unpaid cancellation rules, timed waitlist offers, unpaid hold expiry, the API/UI surfaces, and focused Build 8 tests.
- **What came back:** A controllable clock, `calculateRefund`, refund support in the mock gateway, atomic booking cancellation, waitlist entry and offer data in memory/SQLite, seat-offer and maintenance services, API routes, basic frontend controls, and focused tests.
- **What was wrong (or "nothing"):** The first implementation needed a Build 8 compile fix in the seat service return object. The existing Build 7 API test that said paid cancellation was unsupported also had to be updated to expect a refunded booking, and the cancellation test was given a future event date. The instructor-supplied `docs/debugging-exercise.md` was not present in the repository, so its write-up could not be added. I reviewed the seat, refund, expiry, and waitlist paths and ran the complete test suite.
- **Additional Build 8 review:** Added a debugging write-up in `docs/debugging-exercise.md`, expanded waitlist and refund tests, documented the Build 8 API routes in OpenAPI, and fixed the plain-JavaScript and React countdown surfaces.

## Build 9

### Prompt 1: Build 9 prompt
- **What I asked:** Add signed paid-ticket QR codes, staff check-in, forged and duplicate rejection, atomic simultaneous check-in, security headers, rate limiting, a staff browser page, CI, tests and OpenAPI documentation.
- **What came back:** HMAC-signed QR payloads, a check-in service and atomic repository update, staff API route and page, response security headers, a basic POST rate limit, GitHub Actions CI, and Build 9 tests.
- **What was wrong (or "nothing"):** I reviewed the first draft and added explicit SQLite migration support for `checked_in_at`, a `checkins` table, memory-repository parity, duplicate-scan first-used details, and OpenAPI coverage. QR codes do not contain card or personal data.

### Prompt 2: fix the failed CI setup
- **What I asked:** Inspect the failed Build 9 workflow and make the CI install step work.
- **What came back:** The workflow stopped in `actions/setup-node` before running tests because npm caching requires a lockfile; this package has no external dependencies.
- **What was wrong (or "nothing"):** Generated the matching dependency-free `package-lock.json`. Verified `npm ci` and `npm test` locally: all 207 tests passed.

### Prompt 3: close the submission review gaps
- **What I asked:** Display paid tickets as scannable QR images, separate the QR signing secret from the login-token secret, and add the missing security and environment documentation.
- **What came back:** A locally hosted QR encoder, an independent QR secret, production secret checks, and the missing documentation.
- **What was wrong (or "nothing"):** The previous ticket page showed the signed code as plain text and reused the login secret. I added a scannable image with a manual-code fallback, reject identical configured secrets, and documented the required environment variables and security controls.