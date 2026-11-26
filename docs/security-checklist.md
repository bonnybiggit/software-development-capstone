# Security review

| Area | Control and verification |
| --- | --- |
| Authentication and sessions | Salted scrypt, constant-time hash/signature comparison, signed expiring tokens and persistent revocation. Browser bearer tokens are tab-scoped. JSON responses use `Cache-Control: no-store`. |
| Authorization | Server guards check roles, services check ownership, and the check-in update also verifies assignment and event. Staff signup grants no event access. |
| Input and database | Validate body shape and field types, cap JSON bodies at 64 KiB, use prepared SQLite statements, and enforce constraints and atomic booking/scan updates. |
| Browser | Use text and DOM APIs for user data, enforce same-origin scripts/styles and blocked framing/objects through CSP, disable MIME sniffing and referrer leakage. Static files must resolve under `public/`. |
| Abuse | Limit login/signup to 20 shared attempts and check-in to 120 attempts per socket IP per minute. The response includes `Retry-After`. Behind a proxy this may be the proxy IP. |
| Sensitive data | Secrets come from the environment. Tickets carry only a booking reference and issue time. Demo credentials are local fixtures. SQLite stores booking status and the first check-in time. |

## Git history review

Reviewed 32 reachable pre-submission commits for common credential signatures and tracked database or environment-file paths. The scan found no matching real-token signatures or tracked database/environment files. The tracked demo and test credential references are deliberately non-production fixtures. This was a pattern and path review of the available Git history.
