export const systemClock = { now: () => Date.now() };

// Group 38 selected these configurable defaults for the project.
export const defaultTiming = { bookingHoldMs: 5 * 60_000, offerHoldMs: 15 * 60_000 };
