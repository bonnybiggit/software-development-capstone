# Build 6 — Frontend on mock data

Build 6 adds two browser pages with plain HTML, CSS, and ES modules. `public/js/api.js` is the data access boundary and uses `mockData.js`. The pages use the existing server for static files. The SQLite API remains available for the API walkthrough.

| Story | Screen acceptance criteria |
| --- | --- |
| S05 | Browse all demo events at `/`. Search by title or venue, filter by city, maximum price, inclusive dates and available seats, and sort by date, price or availability. Show an informative empty state. |
| S06 | Open an event to see its date, venue, and ticket tiers. Mark sold-out tiers and disable them. Limit the quantity to 10 or remaining seats, whichever is lower. Display the exact total in naira and start a five-minute hold when checkout begins. |
| S07 | Select a demo card outcome at checkout. A simulated decline shows an error and allows retry. Successful payment shows a booking reference. An expired hold restores availability and rejects payment. |

Event listings are fictional examples at Nigerian venues, and the bundled photographs are AI-generated illustrations. Mock bookings are scoped to the browser tab's session. Navigating away leaves a pending hold active until its countdown expires. Checkout accepts only the selected demo outcome and collects no card details.

## Verify locally

Run `npm.cmd start` and open [the homepage](http://localhost:3000/) or [Lagos Tech Meetup](http://localhost:3000/event.html?id=lagos-tech). Try search and filters, select a tier and quantity, then simulate a decline followed by approval. [Lagos Rooftop Sessions](http://localhost:3000/event.html?id=lagos-rooftop) includes a sold-out tier. Run `npm.cmd test`, `npm.cmd run demo`, and `npm.cmd run oversell` for automated and regression checks.
