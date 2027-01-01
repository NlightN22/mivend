# Health endpoints

Status: agreed standard for every service (issue #477, owner agreed 2027-01-01).

One small contract for every service, so a balancer and monitoring behave the same everywhere. The shop server
implements it in `apps/server/src/health/`; the other services (analytics, approvals, integration) adopt the same
three rules in their own repositories.

| Path | Question it answers | Checks | Failure |
| --- | --- | --- | --- |
| `/health/live` | Does the process answer? | Nothing else. Never the database: a database outage must not restart every instance. | never 503 while the process runs |
| `/health/ready` | May this instance take traffic? | Only what it cannot work without: the database (`SELECT 1`, 2 s timeout, result cached 3 s, concurrent checks share one probe). | 503 takes the instance out of balancing |
| `/health/deep` (later, optional) | Diagnostics for people and monitoring. | Status, latency and version per dependency. Protected (authentication or internal network), because it describes the infrastructure. | not for balancers |

- External services (broker, approvals, analytics, search, object store) are NOT checked by `ready`: one neighbour's
  outage degrades a feature and must not remove every instance.
- The port opens only after migrations and initialisation finished (`withBootstrapLock` boots first), so a ready answer
  at start needs no extra flag.
- A failed result is cached 3 s too, so recovery shows up to 3 s late; a probe that timed out leaves its query on the pool (at most one per 3 s).
- Bodies are a status word only (`{"status":"ok"}` / `{"status":"unavailable"}`), no details, no credentials, `Cache-Control: no-store`.
- Processes without an HTTP port (workers, consumers) leave a last-successful-cycle mark in shared storage that the
  nearest service shows in the deep check (not built yet).
- Balancer: least connections, HTTP check on `/health/ready`, TLS termination; no sticky sessions (sessions are in the database).
- A green health check is not a business check: real scenarios (open the portal, sign in, read the catalogue) are
  watched in monitoring separately.
- Vendure's own `/health` stays as is (compose healthchecks use it); new balancer rules use `live` and `ready`.
