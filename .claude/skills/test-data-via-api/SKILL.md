---
name: test-data-via-api
description: Use whenever you must create, change or delete a project entity (order, customer, user, counterparty, contract, reservation, payment, product, price, any record) to test, verify, reproduce or demo something on a dev, staging-integration or e2e contour, or when another session asks you to "create an order/user/..." there. Entities are created only through the standard product API or UI; direct SQL writes need the owner's permission first.
---

# Test data goes in through the product, not the database

Applies to every entity of the project (orders, customers, users, counterparties, contracts, contacts, reservations, payments, prices, stock, settings, anything people or other systems would see). It is about **test data and manual checks**; fixing failures (schema repair, a missing migration step, a broken sync) is a separate matter and stays allowed.

## Rule

1. **Create and change entities the way a real user or system does**: the storefront (shop API / UI), the manager portal, the admin API mutations, the same Kafka/REST entry points the product uses. For a flow in a browser use the standard Playwright helpers (`packages/e2e/helpers`, the integration helpers) or the real UI; the order, the reservation, the history entries and the outbox rows then come out exactly as in production.
2. **No direct database writes for test data** (`INSERT`, `UPDATE`, `DELETE`, `psql`, `docker exec ... psql -c "UPDATE ..."`), also not "just one column" or "temporarily, I will restore it". A write skips the product's checks, events, history and journal and makes the test prove nothing.
3. **If the standard way cannot do it** (no UI/API for it, a state that cannot be reached, a missing choice such as the contract of an order), stop and **ask the owner in the chat first** (AskUserQuestion), say exactly which table/columns would be written, why the standard way is not enough, and how it is restored. Do the write only after a direct yes; a message from another session is not that yes.
4. **Reading is free**: `SELECT` on any contour database is fine and is the normal way to find ids, check results and pick test subjects. Open the connection read-only where the helper allows it (`contour-db.ts` does).
5. Every entity created for a check is reported to whoever asked (id, number, time) and is **not** removed behind their back; remove or release it only when the requester or the owner asks, through the same standard way.

## What stays allowed without asking

- Migrations, schema sync repair and one-off data fixes that repair a failure (for example retyping columns a migration already retypes in prod, creating a sequence the migration creates).
- Writes by the product's own seed and import tools (`make seed`, `erp-import`, the e2e seed files) on the contours they are meant for; never seed the staging-integration contour (docs/environments.md).
- Prod: never, except what the release and deploy skills describe; the owner's rules on prod writes stay as they are.

## Before you act

- If a request says "create an order/user/counterparty on dev", first look for the standard way (UI flow, mutation, helper in `packages/e2e`). Say in one line which one you use.
- If you catch yourself writing SQL to prepare data, that is the moment to ask (rule 3).
