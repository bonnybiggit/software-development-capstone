# Deployment preparation — Render

Use a paid Node.js web service with one persistent disk mounted at `/var/data`. Set `DB_PATH=/var/data/ticketing.db`; SQLite's database, WAL and SHM files then live on the disk. A plain service filesystem is ephemeral. See [Render persistent disks](https://render.com/docs/disks).

Use Node 22.13 or newer in the Node 22 series, set the build command to `npm test`, the start command to `npm start`, and the health check path to `/health`. The app binds to the platform-supplied `PORT`. Disable automatic deployment while the course PRs are open. See [Render web services](https://render.com/docs/web-services).

Set `AUTH_SECRET` and `TICKET_SECRET` to distinct random values of at least 32 bytes through the platform's environment settings. Keep them stable across restarts and keep backups of the SQLite database. Rotating the auth key signs users out. Rotating the ticket key requires attendees to reopen My Tickets for a new QR. Use the confirmed `BOOKING_HOLD_MS` and `WAITLIST_OFFER_MS` once the instructor supplies them. See [Render environment variables](https://render.com/docs/configure-environment-variables).

Before a public deployment, verify HTTPS, restart persistence on the mounted volume, and the organizer-to-attendee-to-staff flow with fresh accounts. The application's IP limiter uses the direct socket address. If an ingress proxy shares one address across users, confirm or configure per-client throttling at the ingress. Keep the demo seed and its shared password in local or restricted demo environments.
