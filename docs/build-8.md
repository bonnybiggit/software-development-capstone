# Build 8 — Refunds, waitlist, and expiry

## Acceptance criteria

| Story | What to verify |
| --- | --- |
| S09 | The refund quote shows 100% at seven days or more, 50% at two days or more but under seven, and zero below two days. Half refunds round down to the smallest currency unit. The exact start time and later return `EVENT_STARTED`. Confirming cancellation releases seats once, records any mock refund once, and refuses a stale quote. |
| S10 | A pending booking cannot be paid at or after its stored deadline. The maintenance job marks it cancelled with reason `expired` and releases its seats once. Paid bookings are unaffected. |
| S11 | A signed-in attendee can join a sold-out tier at the end of the queue. A tier with available seats returns `NOT_SOLD_OUT`; an existing active entry returns `ALREADY_ON_WAITLIST`. |
| S12 | A released seat is reserved for the oldest waiting attendee. At the offer deadline, acceptance returns `OFFER_EXPIRED` and maintenance passes the seat to the next attendee. Accepting a live offer creates one pending booking using the seat already held. |

My Tickets shows a refund quote before confirmation and lists waitlist offers with countdowns. Sold-out tiers show **Join waitlist**. The API protects quotes, cancellations, and offers by attendee role and ownership.

## Provisional development timing

The instructor brief specifies deadlines but supplies no numeric durations in the available course references. The requester authorized these values for development and testing pending instructor confirmation:

- `BOOKING_HOLD_MS=300000` (five minutes)
- `WAITLIST_OFFER_MS=900000` (fifteen minutes)

The server uses these provisional defaults when the variables are unset. Existing deadlines stay fixed if configuration changes. On upgrade, legacy pending bookings acquire a deadline based on their original creation time. Expiry is enforced at the deadline and maintenance checks once per second.

## Verification

Run `npm.cmd test`, `npm.cmd run demo`, and `npm.cmd run oversell`. Start the seeded server using the README and open [My Tickets](http://localhost:3000/tickets.html). In separate browser sessions, reserve the last seat with one attendee and join that tier's waitlist with another. Pay and review the refund before confirming cancellation, then accept the offer from the waiting account.

The separate instructor debugging handout is unavailable. Its write-up and confirmation of both durations remain open.
