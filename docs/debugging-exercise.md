# Build 8 substitute debugging exercise

This exercise uses a defect in Group 38's implementation. The separate instructor handout was unavailable.

1. **Reproduce.** Fill a tier, add two attendees to the queue, and cancel the holder's booking. Advance the fixture clock to the first offer's exact deadline before running maintenance.
2. **Failing test.** Add an assertion that the first person's active waitlist is empty at the deadline. The focused test failed because the offer was still listed as `offered`.
3. **Root cause.** The list query filtered by stored status alone. The acceptance service checked the deadline, so the UI advertised an offer the API would reject until maintenance updated its status.
4. **Fix.** Bind the repository clock to the list query and show offered entries only while their deadlines are in the future. Keep seat release and the next FIFO offer in the maintenance transaction.
5. **Passing test.** Rerun the focused test. It checks that the expired offer is hidden and rejected at its deadline, then maintenance gives the seat to the next attendee and only one acceptance succeeds.

```powershell
node --test --test-name-pattern='waitlist holds a seat' test/lifecycle.test.js
```
