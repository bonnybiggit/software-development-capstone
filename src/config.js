import { provisionalTiming } from './lib/clock.js';

const rawPort = process.env.PORT ?? '3000';
export const port = Number(rawPort);

if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) {
  throw new Error('PORT must be a whole number from 1 to 65535');
}

function duration(name, fallback) {
  const configured = process.env[name];
  if (configured === undefined) return fallback;
  const value = Number(configured);
  if (!/^\d+$/.test(configured) || !Number.isSafeInteger(value) || value < 1
      || value > Number.MAX_SAFE_INTEGER - Date.now()) {
    throw new Error(`${name} must be a positive duration in milliseconds`);
  }
  return value;
}

export const timing = {
  bookingHoldMs: duration('BOOKING_HOLD_MS', provisionalTiming.bookingHoldMs),
  offerHoldMs: duration('WAITLIST_OFFER_MS', provisionalTiming.offerHoldMs),
};
