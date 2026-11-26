CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT,
  password_hash TEXT,
  role TEXT CHECK (role IN ('attendee', 'organizer', 'staff'))
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  city TEXT NOT NULL CHECK (length(trim(city)) > 0),
  venue TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published'))
) STRICT;

CREATE TABLE IF NOT EXISTS ticket_tiers (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  capacity INTEGER NOT NULL CHECK (capacity >= 1),
  sold INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0 AND sold <= capacity)
) STRICT;

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  tier_id TEXT NOT NULL REFERENCES ticket_tiers(id),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded', 'checked_in')),
  created_at TEXT NOT NULL,
  expires_at INTEGER,
  cancellation_reason TEXT CHECK (cancellation_reason IN ('expired', 'attendee')),
  refund_cents INTEGER CHECK (refund_cents >= 0 AND refund_cents <= amount_cents),
  checked_in_at TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS staff_assignments (
  event_id TEXT NOT NULL REFERENCES events(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (event_id, user_id)
) STRICT;

CREATE INDEX IF NOT EXISTS staff_assignments_user ON staff_assignments (user_id, event_id);

CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY,
  tier_id TEXT NOT NULL REFERENCES ticket_tiers(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('waiting', 'offered', 'accepted', 'expired')),
  offer_expires_at INTEGER,
  booking_reference TEXT UNIQUE REFERENCES bookings(reference),
  CHECK ((status = 'waiting') = (offer_expires_at IS NULL)),
  CHECK ((status = 'accepted') = (booking_reference IS NOT NULL))
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_active_user ON waitlist (tier_id, user_id)
  WHERE status IN ('waiting', 'offered');
CREATE INDEX IF NOT EXISTS waitlist_fifo ON waitlist (tier_id, status, id);
CREATE INDEX IF NOT EXISTS waitlist_expiry ON waitlist (status, offer_expires_at);
CREATE INDEX IF NOT EXISTS waitlist_user ON waitlist (user_id, id);

CREATE INDEX IF NOT EXISTS events_organizer ON events (organizer_id);
CREATE INDEX IF NOT EXISTS events_status_start ON events (status, starts_at);
CREATE INDEX IF NOT EXISTS tiers_event ON ticket_tiers (event_id);
CREATE INDEX IF NOT EXISTS bookings_tier ON bookings (tier_id);
CREATE INDEX IF NOT EXISTS bookings_user ON bookings (user_id);
