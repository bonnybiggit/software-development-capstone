# Render deployment configuration

Use one paid Node.js Web Service with a persistent disk. This is the planned configuration, with public deployment deferred.

| Setting | Value |
| --- | --- |
| Repository branch and root | `main`, repository root |
| Runtime and instance | Node, one paid web service instance with a persistent disk |
| Build command | `npm test` |
| Start command | `npm start` |
| Health check | `/health` |
| Disk mount | `/var/data` |
| Auto-deploy | Off until deployment is authorized |

Use these environment settings. Render accepts a Node version range in `NODE_VERSION`. [Render Node version settings](https://render.com/docs/node-version) · [Web service settings](https://render.com/docs/web-services)

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `>=22.13.0 <23` |
| `PORT` | Render-provided value, normally `10000` |
| `DB_PATH` | `/var/data/ticketing.db` |
| `AUTH_SECRET` | Generated random secret of at least 32 bytes |
| `TICKET_SECRET` | Independently generated random secret of at least 32 bytes |
| `BOOKING_HOLD_MS` | `300000` |
| `WAITLIST_OFFER_MS` | `900000` |

Keep the two secrets stable across restarts. Back up the SQLite database using a SQLite-safe backup method. The database and its WAL/SHM files live under the persistent mount. Run `npm run seed` only for a restricted demo environment. [Render persistent disks](https://render.com/docs/disks) · [Environment and secrets](https://render.com/docs/configure-environment-variables)

**Free-tier limits.** Free Web Services cannot attach a persistent disk. They spin down after 15 idle minutes, can take about a minute to wake, and lose local SQLite data at spin-down, restart, or redeploy. Render allocates 750 free instance hours per workspace per calendar month. A free preview is disposable with this SQLite app. [Render free-tier limits](https://render.com/docs/free)

When deployment is authorized, verify HTTPS, restart persistence, and the organizer-to-attendee-to-staff flow. Confirm rate limiting at the ingress if the proxy presents a shared socket IP to the app.

## Existing Render Free demo

Set `DEMO_SEED=true` under **Environment** and use `npm start` as the start command. Startup restores the six sample events in the same database the API uses. Keep the current `DB_PATH`; if unset, it defaults to `data/ticketing.db`. Initialize on startup because a build-time seed cannot preserve data across Free service restarts.

For organizer and staff access, set `DEMO_ORGANIZER_PASSWORD` and `DEMO_STAFF_PASSWORD` to different password-manager-generated secrets of at least 16 characters. Their respective emails are `organizer@group38.example` and `staff@group38.example`. Leave either variable unset to skip provisioning that account. Known legacy privileged credentials are retired when demo initialization runs. Register a separate attendee to verify My Tickets. Saving environment changes and redeploying can discard the current Free SQLite file, including registered accounts, regardless of how the seed behaves. Use persistent hosting if that data must survive.
