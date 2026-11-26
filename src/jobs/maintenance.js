export function runMaintenance(seats) {
  return seats.expireReservations();
}

export function startMaintenance(seats) {
  const run = () => runMaintenance(seats).catch((error) => console.error('Reservation maintenance failed:', error.message));
  run();
  const timer = setInterval(run, 1000);
  timer.unref();
  return () => clearInterval(timer);
}
