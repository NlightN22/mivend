# Hub-to-branch sync on Kafka (decided, #443)

Status: decided architecture. Production runs with the transport off (no branch exists, see `docs/deployment.md`);
the RabbitMQ implementation is the only one in the code until the Kafka transport replaces it. No compatibility
layer between the two: the Kafka transport replaces RabbitMQ in one change.

## Why Kafka

The exchange with the external systems already runs on the same broker. A second broker doubles the operational
surface (nodes, backups, monitoring, credentials). Hub-to-branch sync uses that broker and its operator; there is no
second cluster.

## Topic rules

- One entity per topic, one writer role per topic, name `mivend.<entity>.events.vN` (singular kebab-case entity),
  protobuf contract in `@nlightn22/event-contracts`, a `type` discriminator inside, key = the entity `uuid`.
- Hub facts and branch commands live in separate topics. Topics are created by the broker operator with the ACL
  script, never auto-created.
- Idempotency is on mivend's side: by entity `uuid` plus operation/version (`eventId` is a redelivery key only).
- One partition at the start (per-entity ordering matters, volume is low). Retention 30 days, time based, delete
  policy; no compaction because events are facts, not state snapshots.

## Visibility: shared reference data, per-branch private data

Kafka ACLs are per topic (or per prefix), so a branch that reads a shared topic sees every other branch's events.
Common practice for tenants is a topic per tenant under a hierarchical name with prefixed ACLs
([Kafka multi-tenancy](https://kafka.apache.org/43/operations/multi-tenancy/)). The decision:

| Data | Topics | Who reads |
| --- | --- | --- |
| Reference data identical for every branch (products, prices, administrators) | shared `mivend.<entity>.events.v1` (hub writes) | every branch |
| Data of one branch (orders, customers, credit terms, reservations, payments) | per branch, prefix `mivend.branch.<branch-id>.` | that branch only, plus the hub |

- A branch principal gets Read on its own down-prefix and Write on its own up-prefix, nothing else.
- The topic name is computed from the event type and the target; adding a branch needs no code change, only its
  topics and principal from the broker operator.
- Shared topics created on dev: `mivend.product|price|customer|credit-terms|administrator|order.events.v1` (hub
  writes) and `mivend.branch-order|branch-reservation|branch-payment.events.v1` (hub reads). They are the starting
  set and the final names follow the writer-role rule; per-branch private data moves to the prefixed topics when the first branch exists, before any branch
  principal is requested.

## Consumer groups

One group per instance, `mivend-<instance-id>-sync`; the hub reads in `mivend-hub-sync` (covered by the existing
`mivend-hub` group prefix ACL).

## Offline branch and initial load

A branch that was offline catches up from its committed offsets, in order, without duplicates (idempotency above).
After more than the retention (30 days) offline, or for a brand new branch, the log is not enough: the hub performs
an initial load of the branch's data (not the log) before the branch consumes from the current offsets.

## Production network

The public broker listener accepts only listed IP addresses: a branch host needs a fixed public IP and its own
rule, and a branch with a dynamic IP cannot be connected.

## Not decided yet

Per-branch topic names and the initial load procedure are fixed when the first branch is real; nothing is built for
them before.
