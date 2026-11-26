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
