# AI log

## Build 1

- **What I asked:** Help complete the urgent capstone submission described in the attached PDF.
- **What came back:** Codex identified Build 1 as the immediate assignment, checked out the course's Build 1 snapshot, reviewed the booking rules, and ran the demo and benchmark.
- **What was wrong and what changed:** The starter accepted missing attendee IDs and could calculate a total outside JavaScript's safe integer range. The review added validation before any seats are reserved. The benchmark also now uses unique references and evenly spaced lookups, with the booking count supplied on the command line.

### Verification

The terminal demo sold all three seats, rejected Bayo's request for two when one remained, retrieved Ada's booking by reference, and returned Chidi at the front of the waitlist after Ada cancelled. Additional assertions checked that rejected bookings leave capacity unchanged, repeat cancellation releases seats only once, and a later waitlist entry cannot skip the head of the queue.

| Bookings | Array.find | Map.get |
| ---: | ---: | ---: |
| 100,000 | 254.49 ms | 0.44 ms |
| 200,000 | 529.48 ms | 0.39 ms |

Each run performed 500 lookups. Array.find scans entries in order, so a lookup takes O(n) in the worst case. Map.get uses the reference as a key and takes expected O(1) time per lookup. Doubling the dataset roughly doubled the measured scan time, while the Map timing stayed below 1 ms. Exact timings vary by run.

Run the comparison with `npm run benchmark` and `npm run benchmark -- 200000`.

## Build 2

| What was asked | What Codex produced | Review findings and changes |
| --- | --- | --- |
| Read the course materials and propose a plan before editing. Then draft the stories and acceptance criteria only. | A staged plan, `docs/build-2.md`, and a link from the backlog. | The instructor's date story mentions title order within a day, while the coding prompt says earliest first and breaks ties by title and ID. The full start-time interpretation and the three S04 criteria were recorded for group review. |
| Add publishing, unpublishing, and event summaries with focused tests. | Public listings hide drafts and report the cheapest tier and seats remaining. Five tests and the Build 1 demo passed. | The sandbox blocked the default test runner's child process. The tests passed in a single process with `--test-isolation=none` and again with the default runner outside the sandbox. |
| Implement a stable merge sort and test it before adding search. | A split-and-merge implementation that takes the left item on ties and returns a new array. The suite reached 13 passing tests. | Codex checked stability across halves, input preservation, and custom comparators. Source inspection found no built-in sort call. |
| Add filtering and sorting with the custom merge sort, and use the provisional full start-time rule. | Text, city, date, price, and availability filters, three sort options, and 11 search tests. The suite reached 24 passing tests. | Date bounds include the full UTC upper day. Tests reject impossible calendar dates and verify that offsets representing the same instant tie. |
| Finish the remaining criteria, wire up `npm test`, verify the suite and demo, and open a pull request. | Added five inventory tests, extended public-search coverage, and configured `npm test` to run `node --test`. | Codex found that event creation could roll February 30 into March. Added a calendar check and a regression assertion. `npm test` passed 29 tests with zero failures. `npm run demo` passed the capacity, reference lookup, cancellation, and waitlist checks. |

The requester reported personally running `npm test` in PowerShell and seeing 29 passes and zero failures. They then confirmed that Group 38 approved all three S04 publishing criteria and the full start-time sort rule, with ties broken by title and then ID. Codex recorded those decisions in the Build 2 documentation before merging PR #2.

## Build 3

- **What was asked:** Complete the instructor's Build 3 scope from merged Build 2, verify the tests and browser startup, and submit the branch for merging.
- **What Codex produced:** Three architecture diagrams, documented acceptance criteria, a booking-transition table, a method-and-path router, and a Node HTTP skeleton with health, static files, and consistent JSON errors.
- **Review and corrections:** Codex checked the transition matrix against the instructor's five permitted moves. During implementation, Codex adjusted the JSON body reader so the error path can finish a response when the input exceeds its limit and so an empty body declared as JSON is treated as malformed. Static file serving checks that the resolved file remains in `public/`, including after resolving links. The instructor specifies the port and default; invalid values are rejected at startup. No group review activity was supplied for this build.
- **Verified:** `npm test` passed all 61 tests, including the 29 Build 2 tests. `npm run demo` passed. Local startup served `/` and `/health` on port 3000, and `PORT=3001` served `/health` on port 3001. Headless Edge rendered the static page.

The requester later reported personally verifying that the official Build 3 page loaded in Firefox.

## Build 4

- **What was asked:** Complete the instructor's in-memory REST API, preserve the earlier builds, verify the full test suite and HTTP examples, then submit Build 4 through a pull request.
- **What Codex produced:** Async repository methods backed by the existing inventory store, event and booking services, a mock gateway, API routing and JSON error mapping, six real-server API tests, and PowerShell curl examples.
- **Review and corrections:** The first test run found a stale Build 3 fixture that assumed `GET /api/events` was unknown. Switched that fixture to an unregistered route so it still checks the original 404 behavior. Payment confirmation rechecks the transition as it updates the in-memory state, so overlapping requests can confirm only one mock charge. Cancellation validates and releases seats in the same synchronous repository operation.
- **Verified:** `npm test` passed 67 tests with zero failures, including all 61 earlier checks. `npm run demo` passed. Every documented curl example passed against a server on port 3104, and the static page returned HTTP 200.

## Build 5

- **What was asked:** Follow the instructor's two-stage SQLite brief, reproduce the last-seat race, fix it in the database, and verify persistence and earlier builds before submitting.
- **What Codex produced:** A SQLite schema and repository with the existing service interface, a repeatable seed, an isolated before-and-after demo, and five tests for constraints, rollback, concurrency, and persistence.
- **Review and correction:** The isolated stale-write example produced 50 booking rows for one sold seat. The tier's capacity check accepted the stale counter, so checking that counter alone missed the problem. The production repository now guards the increment in SQL and commits it with the booking insert. Cancellation similarly updates the booking and releases its seats in one transaction.
- **Verified:** The fixed demo produced one booking and 49 `SOLD_OUT` responses. Removing the SQL guard in an isolated test process made the race test fail. All 72 tests and the Build 1 demo passed. All Build 4 curl calls passed against SQLite. Repeated seeding reused the same event, and an actual server restart preserved the event ID, tier ID, booking reference, whole-unit amount, and seat count.

## Build 6

- **What was asked:** Build the instructor's mock-data frontend with responsive Nigerian event pages, checkout and mock payment, verify the browser flow and regressions, and submit the branch.
- **What Codex produced:** Browse and event pages, generated local artwork, a Promise-based mock API adapter, a five-minute checkout hold, mock decline/retry and confirmation, docs, and six Node frontend tests.
- **Review and corrections:** Updated the static-page regression fixture to expect the new browse page. Browser checks exposed an encoding issue in the PowerShell verification script's naira assertion and a mismatch between the simulated browser clock and the adapter clock. Used an encoding-safe assertion and made the adapter read the active clock on each call. Shortened the search hint and adjusted the technology image crop after inspecting the rendered page.
- **Verified:** `npm test` passed all 78 tests, including the 72 earlier checks. The Build 1 demo and last-seat regression passed. The official server rendered in headless Edge at desktop, tablet, and mobile widths, including keyboard navigation, filtering, checkout expiry, decline/retry and confirmation. The browser flow left the SQLite API's event list unchanged.

The requester reported personally verifying the Build 6 homepage, event images, prices, and availability indicators in Firefox at localhost:3001.

## Build 7

- **What was asked:** Implement the instructor's auth and connected frontend milestone, preserve the earlier storage and booking rules, seed demo accounts, verify the API and browser, and submit the branch.
- **What Codex produced:** Salted scrypt passwords, expiring and revocable signed sessions, server-side role and ownership checks, a fetch-based frontend, login, My Tickets, organizer and staff pages, a SQLite upgrade, and updated tests and demo fixtures.
- **Review and corrections:** The course story and detailed prompt differ on cross-attendee booking errors. The route follows the prompt's `NOT_FOUND` rule for reads and cancellation. Initial browser automation reached an account form before its JavaScript handler was ready. The forms now use POST and keep submission disabled until their handlers are installed. Corrected the verification harness's selector and PowerShell array check before rerunning.
- **Verified:** `npm test` passed all 84 checks, including the updated live frontend tests and a legacy database/session restart test. The Build 1 demo, authenticated overselling regression, and all documented curl commands passed. Headless Edge covered organizer signup and publishing, attendee signup, decline and retry, My Tickets, logout, staff sign-in, wrong-role access, and mobile checkout.

## Build 8

- **What was asked:** Implement the instructor's refund, expiry, and waitlist requirements, verify regressions and browser flows, and submit Build 8. The requester authorized configurable five- and fifteen-minute development values and asked to leave the PR open while the timing and debugging handout are unresolved.
- **What Codex produced:** A clock-injected refund policy, atomic cancellation/refund and maintenance operations, a persistent FIFO waitlist, protected API endpoints, quote confirmation and countdowns, an in-place SQLite migration, and six lifecycle tests.
- **Review and corrections:** The cached course docs and published brief refer to hold and offer durations without specifying values, and the separate handout was unavailable. The browser smoke test initially had an incorrectly escaped countdown assertion; the corrected check passed. Updated the earlier paid-cancellation expectation to reflect Build 8's refund behavior.
- **Verified:** All 90 tests passed, including six new lifecycle tests. A disposable database created with the Build 7 schema retained its event, tier, booking, and original millisecond creation time after upgrade. The Build 1 demo, documented REST walkthrough, and overselling regression passed. Headless Edge verified checkout timing, sold-out waitlist join, refund quote and confirmation, and offer countdown and acceptance on a mobile viewport.

**Finalization:** Group 38 adopted the five- and fifteen-minute settings as project design decisions after the available instructor materials showed no numeric requirement. For the substitute debugging exercise, Codex reproduced the expired-offer listing defect at the exact deadline, observed the new assertion fail, corrected the query, and reran the test successfully. The official handout remained unavailable.

## Build 9

- **What was asked:** Complete the check-in, security, and CI milestone from Build 8, verify the whole flow and repository history, prepare deployment notes, and open a stacked PR without merging either build.
- **What Codex produced:** Signed ticket codes and QR PNGs, organizer staff assignment, staff check-in with an atomic SQLite update, HTTP security headers and throttling, Node 22 CI, tests, security notes, and deployment instructions.
- **Demo review story:** The first browser pass could paste and validate a code, but Edge did not expose its native QR detector. Codex added a local reader for the app's downloaded ticket PNG and reran the flow by uploading the generated image, then pasting the same code to check duplicate rejection. The available instructor branch did not include the referenced encoder. Automatic review blocked a proposed third-party download, so the implementation uses original local code.
- **Verified:** The local suite covers invalid and repeated scans, role and event assignment, concurrent admission, QR PNG decoding, and rate limits. Earlier booking, expiry, refund, and waitlist checks remain.
