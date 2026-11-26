# Build 4 — In-memory REST API

Build 4 exposes the booking flow through HTTP. The route handlers translate requests into service calls. Services enforce ownership, visibility, and booking transitions. An async in-memory repository delegates to the existing inventory rules. Event search still uses the domain filters and custom merge sort. Each server process starts with an empty store.

## Acceptance criteria

| Story | What to verify over HTTP |
| --- | --- |
| S02 | Creating a valid event returns 201 and a draft ID. Missing title or city and invalid dates return `VALIDATION` without creating an event. Drafts stay out of search. |
| S03 | A valid tier returns 201 with zero tickets sold and full capacity. A fractional price or invalid capacity returns `VALIDATION`. An unknown event returns `NOT_FOUND`. |
| S04 | An organizer can publish an event with tiers and unpublish it back to draft. Publishing without tiers returns `INVALID_STATE`. Another caller cannot change the event. |
| S05 | Public search supports the [Build 2 criteria](build-2.md), including inclusive date bounds and full start-time sorting with title and ID for ties. Invalid queries return `VALIDATION`. |
| S06 | Booking two of three seats returns 201, a pending booking, a reference, and the whole-unit total. Invalid quantities return `VALIDATION`. An over-capacity request returns `SOLD_OUT` without consuming seats. |
| S07 | A successful mock payment returns the paid booking and its reference. A decline returns `PAYMENT_DECLINED` and the pending booking can be retried. A cancelled or already paid booking returns `INVALID_TRANSITION`. Only its attendee can pay, and only one charge succeeds for the same booking. |
| Build 4 cancellation | The booking owner can cancel a pending booking. Repeated cancellation releases seats once, and paid bookings cannot be cancelled through this API. |

All API errors use `{"error":{"code":"…","message":"…"}}`. The server distinguishes validation (400), missing caller ID (401), payment decline (402), ownership (403), missing resources (404), state or capacity conflicts (409), and incorrect body media type (415). The `x-user-id` header identifies the caller for the course's in-memory milestone. Authentication and refunds are later milestones.

Run `npm.cmd test` for the complete suite and follow [the curl examples](api-examples.md) to verify the flow against a running server.
