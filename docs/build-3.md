# Build 3 — Architecture, state machine, and server skeleton

Build 3 supplies the architecture and booking rules that later work on mock payment (S07), refunds (S09), and expiry (S10) will use. It introduces no new user stories.

## Acceptance criteria

- **Given** a reader opens [architecture.md](architecture.md), **when** they review the diagrams, **then** they can trace the application layers, see how users, events, tiers, and bookings relate, and identify every allowed booking transition.
- **Given** any pair of booking states, **when** the state machine checks it, **then** exactly the five specified moves are allowed. All other moves throw `INVALID_TRANSITION` when asserted.
- **Given** a registered route with a named parameter, **when** the HTTP method and path match, **then** the router returns its handler and decoded parameter values.
- **Given** the server is running, **when** a client sends `GET /health`, **then** it receives HTTP 200 with `{"status":"ok"}`.
- **Given** a static file in `public/`, **when** the file is requested, **then** it is served with the appropriate content type. Files outside that directory are never served.
- **Given** an unknown API path or malformed API JSON, **when** a client makes the request, **then** it receives the appropriate 404 or 400 with `{"error":{"code":"…","message":"…"}}`. The same error shape is used throughout the skeleton and errors expose no stack trace.
- **Given** PowerShell in the project root, **when** a developer runs `npm.cmd start`, **then** the server uses `PORT` if set and 3000 otherwise. `npm.cmd test` runs the Build 3 checks alongside the existing suite.

## Run from PowerShell

```powershell
npm.cmd start
```

Open [http://localhost:3000/](http://localhost:3000/) for the static page or [http://localhost:3000/health](http://localhost:3000/health) for the health response. Press **Ctrl+C** in the server terminal to stop it. To choose a different port, set `$env:PORT = '3001'` before starting.
