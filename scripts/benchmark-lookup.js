// Run with: npm run benchmark
// Why do we keep bookings in a Map keyed by reference code?
// Finding one booking in an array is O(n). In a Map it is O(1).

const bookings = Number(process.argv[2] ?? 100_000);
const LOOKUPS = 500;

if (!Number.isSafeInteger(bookings) || bookings < LOOKUPS) {
  console.error(`Provide a whole number of bookings of at least ${LOOKUPS}.`);
  process.exit(1);
}

const list = [];
const map = new Map();
for (let i = 0; i < bookings; i += 1) {
  const booking = { reference: `BOOKING-${i}`, number: i };
  list.push(booking);
  map.set(booking.reference, booking);
}

const targets = Array.from(
  { length: LOOKUPS },
  (_, index) => list[Math.floor(((index + 0.5) / LOOKUPS) * bookings)].reference,
);

function time(label, lookup) {
  const start = performance.now();
  for (const reference of targets) lookup(reference);
  const ms = performance.now() - start;
  console.log(`${label.padEnd(12)} ${ms.toFixed(2).padStart(10)} ms for ${LOOKUPS} lookups`);
  return ms;
}

console.log(`${bookings.toLocaleString()} bookings in memory\n`);
const listMs = time('Array.find', (ref) => list.find((b) => b.reference === ref));
const mapMs = time('Map.get', (ref) => map.get(ref));
console.log(`\nThe Map was about ${Math.round(listMs / Math.max(mapMs, 0.001)).toLocaleString()}x faster.`);
console.log('Compare sizes with npm run benchmark -- 200000.');
