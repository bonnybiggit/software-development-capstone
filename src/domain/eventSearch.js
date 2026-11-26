import { DomainError } from './errors.js';
import { mergeSort } from './sorting.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

function parseDateBound(value, field) {
  if (value === undefined) return undefined;

  const isDateOnly = typeof value === 'string' && DATE_ONLY.test(value);
  if (typeof value !== 'string' || (!isDateOnly && !ISO_TIMESTAMP.test(value))) {
    throw new DomainError('VALIDATION', `${field} must be an ISO date or timestamp`);
  }

  const time = Date.parse(value);
  const day = Date.parse(value.slice(0, 10));
  // Date.parse can roll an impossible date, such as February 30, into March.
  if (!Number.isFinite(time) || !Number.isFinite(day)
      || new Date(day).toISOString().slice(0, 10) !== value.slice(0, 10)) {
    throw new DomainError('VALIDATION', `${field} must be a valid date`);
  }

  if (field === 'to' && isDateOnly) return time + 24 * 60 * 60 * 1000 - 1;
  return time;
}

export function filterEvents(summaries, {
  q, city, from, to, maxPriceCents, onlyAvailable,
} = {}) {
  const text = q?.trim().toLowerCase();
  const wantedCity = city?.trim().toLowerCase();
  const fromTime = parseDateBound(from, 'from');
  const toTime = parseDateBound(to, 'to');

  if (maxPriceCents !== undefined && (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)) {
    throw new DomainError('VALIDATION', 'maxPriceCents must be a nonnegative whole number of cents');
  }

  return summaries.filter((event) => {
    if (text && !event.title.toLowerCase().includes(text)
        && !event.venue.toLowerCase().includes(text)) return false;
    if (wantedCity && event.city.toLowerCase() !== wantedCity) return false;

    const startTime = Date.parse(event.startsAt);
    if (fromTime !== undefined && startTime < fromTime) return false;
    if (toTime !== undefined && startTime > toTime) return false;

    if (maxPriceCents !== undefined
        && (event.minPriceCents === null || event.minPriceCents > maxPriceCents)) return false;
    return !onlyAvailable || event.seatsLeft > 0;
  });
}

function compareValues(first, second) {
  if (first < second) return -1;
  if (first > second) return 1;
  return 0;
}

const comparators = new Map([
  // Group 38 chose full start time as the primary date sort key.
  ['date', (first, second) => Date.parse(first.startsAt) - Date.parse(second.startsAt)],
  ['price', (first, second) => compareValues(first.minPriceCents ?? Infinity, second.minPriceCents ?? Infinity)],
  ['availability', (first, second) => second.seatsLeft - first.seatsLeft],
]);

export function sortEvents(summaries, sortBy = 'date') {
  const compare = comparators.get(sortBy);
  if (!compare) {
    throw new DomainError('VALIDATION', 'sort must be date, price, or availability');
  }

  return mergeSort(summaries, (first, second) =>
    compare(first, second)
    || compareValues(first.title.toLowerCase(), second.title.toLowerCase())
    || compareValues(first.id, second.id));
}

export function searchEvents(summaries, criteria, sortBy) {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
