# REST API examples

Start the server using the [local setup](../README.md#build-7-connected-app), with `DEMO_ORGANIZER_PASSWORD` set before running the seed command. In a second PowerShell window, set that same private variable and run the commands below.

```powershell
$base = 'http://localhost:3000'
curl.exe --fail-with-body -sS "$base/health"

$organizer = @{ email = 'organizer@group38.example'; password = $env:DEMO_ORGANIZER_PASSWORD } | ConvertTo-Json -Compress |
  curl.exe --fail-with-body -sS --json '@-' "$base/api/auth/login" | ConvertFrom-Json
$buyer = @{ email = "example-$([guid]::NewGuid().ToString('N'))@example.test"; password = [guid]::NewGuid().ToString('N') } | ConvertTo-Json -Compress |
  curl.exe --fail-with-body -sS --json '@-' "$base/api/auth/signup" | ConvertFrom-Json
$orgHeader = "Authorization: Bearer $($organizer.token)"
$buyerHeader = "Authorization: Bearer $($buyer.token)"
curl.exe --fail-with-body -sS -H $buyerHeader "$base/api/auth/me"

$event = '{"title":"Lagos API Walkthrough","city":"Lagos","venue":"Yaba Hub","startsAt":"2026-12-05T17:00:00Z"}' |
  curl.exe --fail-with-body -sS -H $orgHeader --json '@-' "$base/api/events" | ConvertFrom-Json
$tier = '{"name":"General","priceCents":500000,"capacity":3}' |
  curl.exe --fail-with-body -sS -H $orgHeader --json '@-' "$base/api/events/$($event.id)/tiers" | ConvertFrom-Json
curl.exe --fail-with-body -sS -X POST -H $orgHeader "$base/api/events/$($event.id)/publish"
curl.exe --fail-with-body -sS "$base/api/events?q=walkthrough&city=lagos&from=2026-12-05&to=2026-12-05&maxPriceCents=500000&onlyAvailable=true&sort=price"
curl.exe --fail-with-body -sS "$base/api/events/$($event.id)"

$booking = @{ tierId = $tier.id; quantity = 2 } | ConvertTo-Json -Compress |
  curl.exe --fail-with-body -sS -H $buyerHeader --json '@-' "$base/api/bookings" | ConvertFrom-Json
'{"decline":false}' |
  curl.exe --fail-with-body -sS -H $buyerHeader --json '@-' "$base/api/bookings/$($booking.reference)/pay"
curl.exe --fail-with-body -sS -H $buyerHeader "$base/api/bookings/$($booking.reference)"
curl.exe --fail-with-body -sS -H $buyerHeader "$base/api/bookings"

$pending = @{ tierId = $tier.id; quantity = 1 } | ConvertTo-Json -Compress |
  curl.exe --fail-with-body -sS -H $buyerHeader --json '@-' "$base/api/bookings" | ConvertFrom-Json
curl.exe --fail-with-body -sS -X POST -H $buyerHeader "$base/api/bookings/$($pending.reference)/cancel"
curl.exe --fail-with-body -sS -X POST -H $orgHeader "$base/api/events/$($event.id)/unpublish"
curl.exe --fail-with-body -sS -X POST -H $buyerHeader "$base/api/auth/logout"
curl.exe --fail-with-body -sS -X POST -H $orgHeader "$base/api/auth/logout"
```

Sign up with `POST /api/auth/signup` and a JSON body with `email`, `password`, and optional `role`. Organizers can list their events at `GET /api/organizer/events` and edit an owned event with `PATCH /api/events/:id`. Send `{"decline":true}` to simulate a declined mock payment on a pending booking.

Search accepts `q`, `city`, `from`, `to`, `maxPriceCents`, `onlyAvailable` (`true` or `false`), and `sort` (`date`, `price`, or `availability`). Omitting `sort` uses earliest start time. Price fields are integers in the smallest currency unit.

Build 8 adds `GET /api/bookings/:reference/refund-quote` for an attendee's current refund amount. Send that amount as `expectedRefundCents` when confirming cancellation to reject a quote that has changed. Use `POST /api/waitlist` with `{"tierId":"…"}` to join, `GET /api/waitlist` to view your entries, and `POST /api/waitlist/:id/accept` while an offer is active. The JSON timestamps `expiresAt` and `offerExpiresAt` are Unix milliseconds.

Build 9 adds `GET /api/bookings/:reference/ticket` for the owner's signed ticket, `POST /api/events/:id/staff` with `{"email":"…"}` for organizers, `GET /api/staff/events` for assigned staff, and `POST /api/checkin` with `{"eventId":"…","token":"…"}`. On duplicate use, the error includes the original `checkedInAt`.
