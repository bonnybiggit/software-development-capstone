# Build 9 — Ticket QR, check-in, and continuous integration

| Story | Acceptance criteria |
| --- | --- |
| S14 | A paid booking in My Tickets offers a signed QR and a pasteable code. A staff account can check it in only at its assigned event. The accepted scan records a timestamp. |
| S15 | An edited token, wrong event, unpaid booking, cancellation, or refund cannot be admitted. A duplicate returns the time of the first scan. Two simultaneous valid scans produce one admission. |
| S16 | GitHub Actions runs `npm test` on every push and pull request with Node 22. |

## Demo

1. Start the seeded server as shown in the README. As an organizer, open an owned event and assign `staff@group38.example` using **Assign check-in staff**.
2. As an attendee, book and pay for an available ticket. Open **My Tickets → Show ticket QR code** and download the PNG or copy the code.
3. As staff, open [Check-in](http://localhost:3000/checkin.html), select the assigned event, and upload the ticket PNG or paste its signed code. Submit the same code again to see the first scan time.

The available instructor checkout did not contain the referenced QR encoder. The checked-in `public/js/qr.js` is an original, package-free implementation of the subset used by these tickets. Where supported, the staff page can also use the browser's native QR photo detector. Its local fallback reads the app's downloaded PNGs.

For the demo review, see [the AI log](ai-log.md#build-9). [Build 8](build-8.md) records the student-selected timing and substitute exercise. [PR #9](https://github.com/bonnybiggit/software-development-capstone/pull/9) was retargeted to `main` after Build 8 merged.
