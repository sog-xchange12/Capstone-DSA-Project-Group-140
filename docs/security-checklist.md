# Security checklist

- [x] Passwords are stored as salted `scrypt` hashes; plaintext passwords are not returned.
- [x] Login tokens and ticket QR codes are HMAC-signed with separate secrets.
- [x] Production startup requires both `AUTH_SECRET` and `QR_SECRET`; they must differ.
- [x] QR codes contain booking and event identifiers only, not attendee names or payment details.
- [x] Only staff accounts can check in tickets; check-in uses an atomic status update to reject repeat scans.
- [x] API writes are rate-limited by client IP, and responses include security headers.
- [x] SQLite queries use prepared statements and booking inventory changes are atomic.
- [x] `.env` is ignored by Git. Keep real secrets out of source control and use different random values in production.

The in-process rate limiter is intended for this course project. A multi-instance deployment would need shared rate-limit storage and HTTPS termination.
