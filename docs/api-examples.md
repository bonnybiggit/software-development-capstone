# Build 4 API examples

Start the server from the repository root using `npm.cmd start`. Run the following in a second PowerShell window. The examples use fake caller IDs and keep all data in the running server's memory. Press **Ctrl+C** in the server window to stop it.

```powershell
$base = 'http://localhost:3000'
curl.exe --fail-with-body -sS "$base/health"

# Create a draft and add a tier.
$event = '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Yaba Hub","startsAt":"2026-12-05T17:00:00Z"}' |
  curl.exe --fail-with-body -sS -H 'x-user-id: organizer-1' --json '@-' "$base/api/events" |
  ConvertFrom-Json
$tier = '{"name":"General","priceCents":500000,"capacity":3}' |
  curl.exe --fail-with-body -sS -H 'x-user-id: organizer-1' --json '@-' "$base/api/events/$($event.id)/tiers" |
  ConvertFrom-Json

# Publish and search the public listing.
curl.exe --fail-with-body -sS -X POST -H 'x-user-id: organizer-1' "$base/api/events/$($event.id)/publish"
curl.exe --fail-with-body -sS "$base/api/events?q=tech&city=lagos&from=2026-12-05&to=2026-12-05&maxPriceCents=500000&onlyAvailable=true&sort=price"

# Reserve two seats and pay with the mock gateway.
$booking = @{ tierId = $tier.id; quantity = 2 } | ConvertTo-Json -Compress |
  curl.exe --fail-with-body -sS -H 'x-user-id: ada' --json '@-' "$base/api/bookings" |
  ConvertFrom-Json
'{"decline":false}' |
  curl.exe --fail-with-body -sS -H 'x-user-id: ada' --json '@-' "$base/api/bookings/$($booking.reference)/pay"

# Create a separate unpaid booking, cancel it, then unpublish the event.
$pending = @{ tierId = $tier.id; quantity = 1 } | ConvertTo-Json -Compress |
  curl.exe --fail-with-body -sS -H 'x-user-id: bayo' --json '@-' "$base/api/bookings" |
  ConvertFrom-Json
curl.exe --fail-with-body -sS -X POST -H 'x-user-id: bayo' "$base/api/bookings/$($pending.reference)/cancel"
curl.exe --fail-with-body -sS -X POST -H 'x-user-id: organizer-1' "$base/api/events/$($event.id)/unpublish"
```

The payment response has status `paid` and includes the booking reference. To simulate a decline on a pending booking, send `{"decline":true}` to its pay endpoint. The server returns HTTP 402 with `PAYMENT_DECLINED`, and the booking stays pending so the same attendee can retry. The mock gateway accepts no card number.

Search accepts `q`, `city`, `from`, `to`, `maxPriceCents`, `onlyAvailable` (`true` or `false`), and `sort` (`date`, `price`, or `availability`). With no sort specified, the earliest start time comes first. Price fields are integers in the smallest currency unit.
