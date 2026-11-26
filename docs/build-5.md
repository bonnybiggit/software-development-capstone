# Build 5 — SQLite and the last ticket

Build 5 stores the REST API's data in SQLite using Node's built-in `node:sqlite`. The server defaults to `data/ticketing.db`. Set `DB_PATH` to use another database. The Build 1 demo still runs in memory.

## S08 acceptance criteria

- Given one seat left, when 50 buyers book at once, exactly one receives HTTP 201 and 49 receive HTTP 409 with `SOLD_OUT`. The tier has one seat sold and no negative availability. Exactly one booking and one buyer record are saved.
- Removing the guarded reservation causes the last-seat test to fail.
- A failed insert rolls back the seat reservation and the attendee record. A failed cancellation rolls back the seat release, and a repeated successful cancellation releases seats only once.
- After stopping and restarting the server with the same database, the event, tier, booking reference, and seat count are still available.

The schema relates users to organized events and bookings, events to ticket tiers, and tiers to bookings. Foreign keys enforce those relationships, booking references are unique, and checks enforce valid statuses, nonnegative amounts, valid quantities, and `0 <= sold <= capacity`. Indexes support lookups by organizer, published status and date, event, attendee, and tier. User rows hold caller IDs for Build 4's `x-user-id` flow.

## Reproduce and verify

Run `npm.cmd run oversell`. The isolated before case gives every buyer the same stale seat count, then writes that count back. It shows **50 successful booking rows for 1 sold seat**, even though the database capacity check passes. The after case sends 50 HTTP booking requests together and shows **1 success, 49 SOLD_OUT, 1 sold seat, and 1 booking row**.

A JavaScript lock variable only coordinates callers inside a single process. Checking availability twice still leaves a gap before the write where another request can take the seat.

SQLite reserves seats with an atomic `UPDATE` that increments the counter only when the requested quantity fits. Zero changed rows means `SOLD_OUT`. The reservation and booking insert commit together, or both roll back. Cancellation likewise commits the status and seat release together.

Run `npm.cmd run seed` to add the sample published event. Running it again reuses the sample. Run `npm.cmd test` and `npm.cmd run demo` for the regression checks.
