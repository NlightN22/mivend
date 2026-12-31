# High availability (target design)

Status: **design, not implemented.** The production stack today runs on one host (`docs/deployment.md`). This
document fixes the target so the work can be split into independent steps. Tracked by the high availability issue.

## Goals

- Automatic recovery from the loss of one site: recovery time up to about 15 minutes, no manual steps.
- Data loss close to zero for user and manager data. External exchange is protected separately by the broker and
  the resync/replay paths (`docs/sync.md`).
- Sites in different cities, because a single data centre is not a failure domain we can rely on.
- No new single point of failure in the data path: no shared proxy in front of the sites.

## Topology

Three sites, two full and one small:

```
                       DNS (short TTL): public names -> address of the leader's site
                                 |
          +----------------------+----------------------+
     SITE A (full)                                  SITE B (full)
     web (nginx) + frontends + server               web (nginx) + frontends + server
     worker, worker-email                           worker, worker-email
     local HAProxy -> database leader               local HAProxy -> database leader
     Postgres (Patroni) leader  ==sync==>           Postgres (Patroni) replica
     etcd member                                    etcd member
     object store node (zone 1)                     object store node (zone 2)
          \                                             /
           +------------- etcd quorum, 2 of 3 --------+
                                 |
                          SITE C (small witness)
                          etcd member, DNS health checker, object store node (zone 3)
```

Site C holds no database and no application. Its only roles are quorum and the third object-store zone.

## Parts and rules

**Database.** Postgres under Patroni with etcd for the leader lock. Synchronous replication to the nearest replica in
non-strict mode: no loss on a normal failover, and a brief fall back to asynchronous replication if the replica itself
is down (writes keep working). The replica site is chosen so the round trip stays small (tens of milliseconds at most),
because every commit waits for it. WAL archiving to the object store gives point-in-time recovery; a replica is not a
backup, and the backup tool stays in place.

**Application.** Server and worker processes are stateless: the job queue and the scheduled-task locks live in the
database, so several instances run side by side.

**Application to database.** Each application site runs its own HAProxy in TCP mode that asks Patroni which node is
the leader and forwards there. It is a local sidecar, never a shared proxy, so it adds no single point of failure.
The web path does not go through it.

**Web entry.** Public names resolve to the site that currently holds the database leader (the application next to the
leader is the fast one). A health checker outside both application sites rewrites the DNS answer when the leader moves;
records use a TTL of about a minute. Each application site terminates TLS itself, so the certificate must exist on both:
issued with the DNS-01 challenge on each node (HTTP-01 cannot work on a site that receives no traffic).
The DNS provider must have an API (record changes at least; built-in health checks are a bonus).

**Health check.** The checker calls an HTTPS endpoint of the application that proves the database accepts writes, from
several network locations, and acts only after several consecutive failures. Patroni stays the source of truth for who
leads; the external check covers a site that Patroni considers alive but the outside world cannot reach.

**Split brain.** Patroni leadership needs the etcd quorum, so a leader cut off from the quorum demotes itself and an
isolated site cannot take writes. Failover is a Patroni promotion plus a DNS update.

**Files.** Every file is stored in the object store, never on a local or shared volume. The object store runs in three
zones, one per site, with replication factor 3; losing one site keeps both reads and writes. Document PDFs and
contract scans move there from the local directories.

**Broker.** One broker for all exchange: Kafka. Workers on every site join the same consumer group, the broker gives
each partition to exactly one member and rebalances when one stops; no extra coordination is needed. Outbox relays
claim rows with `SKIP LOCKED`; scheduled tasks already take a database lock (`ScheduledTaskRecord`) and are safe on several workers. The second broker used only by the
hub to branch sync is removed.

## What changes in the code and stack (steps, each independently releasable)

1. All files in the object store, no file volumes.
2. No RabbitMQ in the production stack; hub to branch sync moves to Kafka later.
3. Add a health endpoint that proves the database accepts writes (`/health/live` and `/health/ready` exist, `docs/health-endpoints.md`; the write proof is a separate check still to add); confirm with a two-worker test that scheduled tasks and outbox claims run once.
4. WAL archiving and a restore drill.
5. Second site with a replica, local HAProxy, application and web, manual failover rehearsed first.
6. Witness site, etcd, Patroni, then automatic failover with the DNS health checker.

## Open decisions

- DNS provider (API and health checks), site cities and providers.
- Replica distance against commit latency; measure with a real order placement before fixing it.
- Whether the object store runs on our nodes or at a provider.
