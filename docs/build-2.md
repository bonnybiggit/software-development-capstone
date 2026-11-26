# Build 2 — Event search, sorting, backlog, and first tests

Build 2 adds event discovery to the in-memory rules from Build 1. The examples below describe what the rules should do when implemented. Each criterion gives a starting situation (**Given**), an action (**When**), and the result we should be able to check (**Then**).

## S02 — Create an event

As an organizer, I want to create an event with a title, city, venue, and date so people can find it.

- **Given** an organizer, **when** they create an event with a title, city, venue, and valid date, **then** it is saved as a draft with a new ID and stays out of the public list.
- **Given** a missing title or city, or an invalid date, **when** they try to create the event, **then** the operation returns a `VALIDATION` error and saves nothing.

## S03 — Add ticket tiers

As an organizer, I want to add ticket tiers with a price and capacity so I can sell different kinds of ticket.

- **Given** a draft event, **when** the organizer adds a General tier priced at 500,000 kobo with a capacity of 100, **then** the tier is saved with zero tickets sold and 100 seats left.
- **Given** an event, **when** the organizer adds a tier with a price that is not a whole number or a capacity below one, **then** the operation returns a `VALIDATION` error.
- **Given** an event ID that does not exist, **when** the organizer tries to add a tier to it, **then** the operation returns a `NOT_FOUND` error.

## S04 — Publish and unpublish an event

As an organizer, I want to publish and unpublish an event so I can control when it goes public.

**Draft for Group 38 review.** The instructor asks the group to write three criteria in pairs. These are the proposed criteria, pending group confirmation.

1. **Given** a draft event with at least one ticket tier, **when** the organizer publishes it, **then** it appears in the published event list.
2. **Given** a draft event with zero ticket tiers, **when** the organizer tries to publish it, **then** the operation throws `INVALID_STATE` and the event stays a draft.
3. **Given** a published event, **when** the organizer unpublishes it, **then** it returns to draft status and disappears from public search.

The instructor's coding prompt names a publish operation and a public listing operation. The third draft criterion comes from the story's explicit request to unpublish. The group should confirm how to expose that action during review.

## S05 — Search, filter, and sort published events

As an attendee, I want to search, filter, and sort published events so I can find one I like.

### Date sorting wording in the instructor's materials

- The **user story** says the earlier event goes first and also says events on the same day stay in title order. These rules can disagree when an event with a later start time has an alphabetically earlier title.
- The **coding prompt** specifies earliest first with ties broken by title, then ID. It does not say whether sharing a calendar day counts as a tie.

**Proposed interpretation for this build:** Compare the full ISO start time first. Break ties by title, then ID, only when the start times match. For example, a 9 a.m. event called Zeta comes before a 5 p.m. event called Alpha on the same day. If both start at 9 a.m., Alpha comes first. The date criterion below uses this interpretation for group review.

Date-only filters use UTC day boundaries. To filter to a specific time, supply an ISO timestamp with `Z` or an explicit offset such as `+01:00`.

### Acceptance criteria

- **Given** Lagos Tech Meetup and Abuja Jazz Night are published, **when** an attendee searches for `JAZZ`, **then** only Abuja Jazz Night is returned. Text can also match a venue, regardless of letter case.
- **Given** published events in Lagos and Abuja, **when** an attendee filters by city `lagos`, **then** only exact city matches for Lagos are returned, regardless of letter case.
- **Given** published events with different tier prices and a summary with no tiers, **when** an attendee sets a maximum price and sorts by price, **then** results include only events whose cheapest tier is at or below the maximum, cheapest first. With no price filter, an unpriced event sorts last by price.
- **Given** published events with different start times on the same day, **when** an attendee sorts by date, **then** the earliest start time comes first. Equal start times are ordered by title, then ID.
- **Given** a published event at 5 p.m. on 5 December, **when** an attendee filters up to `2026-12-05`, **then** that event is included. Both date bounds are inclusive and a date-only upper bound includes the full day.
- **Given** published events with different numbers of seats remaining, **when** an attendee asks for available events and sorts by availability, **then** sold-out events are excluded and the events with the most seats left come first.
- **Given** events with the same price or the same number of seats left, **when** an attendee sorts by that field, **then** those events are ordered by title, then ID.
- **Given** a bad date, a maximum price that is not a whole number, or an unknown sort option, **when** an attendee searches, **then** the operation returns a `VALIDATION` error.
- **Given** any list of event summaries, including an empty list, **when** it is searched, filtered, or sorted, **then** the operation returns a new list and leaves the original unchanged.

## S06 — Book tickets

As an attendee, I want to book a number of tickets from a tier so I can get a place.

- **Given** a published event with three General seats left, **when** an attendee books two, **then** a pending booking is created for two seats, its price is recorded in whole units of the smallest currency denomination, and one seat remains.
- **Given** one seat left, **when** an attendee asks for two, **then** the operation returns a `SOLD_OUT` error and leaves the bookings and seat count unchanged.
- **Given** any tier, **when** an attendee requests zero, a negative or fractional quantity, or more than ten tickets, **then** the operation returns a `VALIDATION` error.

## S16 — Run the automated tests locally

As a team, we want to run the tests with one command so we can spot problems early.

- **Given** the project, **when** a team member runs `npm test`, **then** Node's built-in test runner runs the suite and the command reports failure if any test fails.

## Build 2 completion checks

- Search, filters, and sorting work without changing the original list. The hand-written merge sort returns a new array and keeps items in their original relative order when the comparator says they are equal.
- Every Build 2 story has acceptance criteria. The tests cover those criteria, including empty lists, sort stability, and the documented error codes.
- `npm test` runs and passes.

From the project root, run `npm test` to check the Build 2 rules and `npm run demo` to check the Build 1 booking and waitlist flow.
