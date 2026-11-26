# Build 7 — Login, roles, and the connected app

| Story | Acceptance criteria |
| --- | --- |
| S01 | Signup defaults to attendee and also accepts organizer or staff. Passwords of 8–128 characters are salted and hashed with scrypt. Duplicate email returns `EMAIL_TAKEN`. Wrong email and wrong password return the same `INVALID_CREDENTIALS` response. Missing, edited, expired, and revoked tokens return `UNAUTHENTICATED`. |
| S02–S04 | An organizer can create and edit an owned draft, add tiers, publish, and unpublish in the browser. Another organizer gets `FORBIDDEN` when trying to modify it. |
| S05–S07 | Browse and filter live event records, open event details, select available tickets, and pay with the simulated gateway. A decline leaves the booking pending and can be retried. Successful payment shows the saved booking reference. |
| S13 | My Tickets shows only bookings belonging to the signed-in attendee. The detailed instructor prompt specifies `NOT_FOUND` for reading or cancelling another attendee's booking. This takes precedence over the story's example of `FORBIDDEN` and protects booking existence. Attendees and staff cannot create events. |

HS256 bearer tokens expire after one hour. A valid token must also refer to an active SQLite session. Sign-out revokes that session, and the browser clears its tab-scoped token. The server loads roles from the account record and checks ownership on each protected request. Existing Build 5 caller IDs remain linked to their data after schema migration. Seed provisioning attaches the demo organizer account to the prior seed organizer ID.

Staff can sign in and view their workspace. QR scanning belongs to Build 9. Live checkout keeps a booking pending until payment or cancellation. Automatic expiry belongs to Build 8, so the Build 6 mock countdown has been removed from live checkout.

## Demo accounts

Run `npm.cmd run seed` against a local demo database. The three accounts are `attendee@group38.example`, `organizer@group38.example`, and `staff@group38.example`. Their shared **demo-only** password is `Group38-Demo-2026!`. The seed script is explicitly invoked and the server never provisions demo accounts at startup.

Go to [Sign in](http://localhost:3000/login.html), [My Tickets](http://localhost:3000/tickets.html), [Organizer dashboard](http://localhost:3000/organizer.html), or [Staff workspace](http://localhost:3000/staff.html). The [REST examples](api-examples.md) exercise the same live API.
