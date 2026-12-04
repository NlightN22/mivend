---
name: bulk-writes
description: Use before adding or changing an entity, service, subscriber or operation that can write many rows at once (fills, imports, bulk actions, closing or recomputing a set). Keeps bulk writes set-sized in statements, journaled, and covered by a statement-count test.
---

# Bulk writes

An operation that can touch many rows costs one statement per batch, never one per row.

- Save the rows as one array with `save()` inside one transaction; split very large sets into batches
  (`save(rows, { chunk })` or a loop) so no statement passes the protocol's 65535-parameter limit.
- No query per row in a subscriber, entity listener or service loop: load with one `IN`/`ANY` query,
  and batch what a subscriber writes (the change journal does, `change-journal-batch.ts`).
- Raw SQL and query-builder update/delete bypass the change journal (`docs/change-journal.md`
  "Known limits"). Do not use them for rows whose changes must be journaled.
- Reads stay bounded and writers of shared rows follow `docs/concurrency.md`.
- Add a test that counts statements and shows the number does not grow with the row count, and time
  the operation at its largest allowed size.
- A portal call for a long write must not be aborted and resent (`adminApi` option `single`), and the
  proxy timeout must be longer than the client's.
