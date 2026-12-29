# Testing strategy

Canonical source of truth for how tests are designed, placed, and run in mivend. Read this
before writing or changing any test — see the `test-design` skill for the mandatory workflow.

## Goals

- Every test has a clear purpose: which risk it proves, at which boundary.
- Every risk is checked at the minimum sufficient level — no reflexive duplication across levels.
- Critical architectural rules are enforced by tests, DB constraints, and lint/CI where possible,
  not only by documentation.
- Adding a feature does not cause unbounded, uncontrolled test growth.

## Levels

### Unit

Pure business logic: invariants, calculations, FSM transitions, strategy selection, input
transformation, overlap classification, allocation rules, scope predicates, retry decisions,
command/event construction.

- No real DB, no RabbitMQ, no external services, no full Vendure app bootstrap.
- Mock only real external dependencies — never the logic under test.
- Does not prove ORM/SQL/transaction/locking behavior.

Location: `src/__tests__/unit/`. Runner: Vitest, root `vitest.config.ts` (`make test`).

### Integration

A single infrastructural seam: repository against real Postgres, SQL queries, unique
constraints, foreign keys, transactions, locking (`SKIP LOCKED`, optimistic/pessimistic),
inbox claim, business-write+outbox atomicity, (de)serialization, resolver→service→DB, RabbitMQ
when the boundary itself is under test, migrations/schema.

Does not automatically become a full user scenario.

Location: `src/__tests__/integration/`. Runner: Vitest, per-plugin `vitest.integration.config.ts`
(`make test-int`).

### Access integration (`make test-access`)

The role x entity visibility matrix over the real Admin/Shop API: list, detail, id guess, nested
field and denied write per role and scope, every hidden claim paired with a superadmin proof that
the row exists. It boots the real server (`ts-node`) against a throwaway database and RabbitMQ vhost
on the test infra, seeds a fixed set through synthetic inbox messages and the Admin API, and drops both at the
end, so it never touches a contour or needs an external service.

Seed (`apps/server/src/__tests__/access/seed/fixture-plan.ts`): branches A/B plus the default,
departments, counterparties (branch A, branch B, branch-less, a point serviced by branch B, a team
observer, a standing grant), staff per role and scope (a head in the default branch too), customers
A/B, contracts, points, documents, settlement documents and balances, branch teams, price-type gap
clients.
Expected sets are spelled out there, not recomputed. Specs live by entity under
`apps/server/src/__tests__/access/`; files run one at a time and restore what they change.
No skips; missing data is seeded, never worked around. Every restricted actor has a hidden row per
entity, and scope `all` must see exactly the superadmin's set.
`access/global-search` compares the global search with every actor's own lists, kind by kind (found if and only if listed).
`access/two-factor` is the exception to the shared server: it starts a second server with `TWO_FACTOR_REQUIRED=true`
and a mail worker on the same database and proves that no route opens a session without the second step (docs/two-factor.md).
Not part of `make test-int`. It is not in CI either: anyone who touches access, scope, seed or order/partner pricing code runs `make test-access` before pushing.

### Component

A complete chain within one plugin/service, e.g.:

```text
enqueue → claim → process → persist result → mark processed
enqueue → processor failure → retryable state → next sweep → success
GraphQL mutation → service → domain operation → persistence → returned projection
```

- Real DI, real repositories, real DB, real internal services of the component under test.
- External boundaries (payment provider, ERP adapter, SMTP, HTTP) are replaced in a controlled way.
- Worker/processor can be invoked directly (no waiting on a real scheduler interval).
- Does not require booting the full central+branch stack.

Location: `src/__tests__/integration/component/` (co-located with integration tests, same
Vitest/DB infra, distinguished by directory and by testing a full chain rather than a single seam).

### Contract

Boundary stability: RabbitMQ event envelope, routing keys, event versions, ERP callback payload,
external webhook payload, GraphQL schema, generated GraphQL operations, adapter interfaces,
central/branch sync formats, required external identifiers, backward compatibility.

Minimum checks: required fields, allowed values, unknown extra fields, still-supported old
version, unsupported version, producer/consumer agreement, no silent field removal/rename,
optional/nullable semantics, routing key stability, correct id uniqueness scope.

Location: `src/__tests__/integration/contracts/` for a given plugin, or a dedicated
`__tests__/contracts/` at the boundary owner (e.g. `plugin-sync` for the RabbitMQ envelope).

### E2E

Only critical user and cross-system routes (see "E2E strategy" below). Never used to enumerate
every validation error, status combination, retry scenario, overlap, isolation variant, or
internal branch — those belong at lower levels.

Location: `packages/e2e/`. Runner: Playwright (`make e2e-dev`). Every e2e target boots a throwaway
stack on its own database (server `:3020`, storefront `:5193`, manager `:5194`), seeds it and drops it
after the run (#274, `docs/environments.md` "Database isolation"); `make dev`'s database is never touched.
About 75 s of boot and seed per run.

Visibility split (#263): the API matrix lives in `make test-access`; `make e2e-dev` (throwaway e2e
database, same seed shape) keeps one see-own and one cannot-see-other browser check per entity, mostly in the
storefront; `make e2e-integration` (staging) keeps only the real ERP exchange and a few end-to-end
scenarios on real data.

## Level selection rule

Each scenario goes at the lowest level that proves it:

- Unit proves a business rule.
- Integration proves a technical seam works.
- Component proves one component's full chain works.
- Contract proves a boundary is stable.
- E2E proves one critical route end-to-end.

Never copy the same scenario set onto every level by default. Example (payment distribution):
allocation variants → unit; write+transaction → integration; inbox accept→process→persist chain
→ component; one main payment user route → E2E.

## Directory structure

```text
src/
├── __tests__/
│   ├── unit/
│   ├── integration/
│   │   ├── (plain integration tests)
│   │   ├── component/
│   │   └── contracts/
```

Do not apply this mechanically to every plugin. Only create `component/`/`contracts/`
subdirectories once a plugin actually has tests of that kind — no empty directories, no
speculative structure. Most plugins today only need `unit/` and `integration/`.

## Database isolation (integration/component tests)

**Decision: schema-per-file, single shared Postgres instance.** Each integration test file
creates its own Postgres schema (e.g. `test_<file-hash>`) instead of `dropSchema: true` against
`public`. This is the minimal change over the current setup — same `mivend_test` database, same
`docker-compose`/GitHub Actions `postgres` service, same `DataSource` bootstrap pattern already
used in every plugin — it only adds a `schema` option and a unique-per-file schema name.

Why not the alternatives: a single shared schema with row-cleanup between tests still races on
DDL when two files `synchronize: true` the same table names concurrently (the exact bug already
hit in `plugin-acquiring`/`reservation`/`counterparty`, currently patched
around with `fileParallelism: false`); DB-per-worker needs new CI provisioning; Testcontainers
adds container startup cost and Docker-in-Docker requirements for no isolation benefit over
schema-per-file at this project's scale — do not introduce it "because it's popular."

Once a plugin's integration config uses schema-per-file, its `fileParallelism: false` workaround
can be removed — files (and, subject to real DB connection-pool limits, workers) may run in
parallel because each owns its own schema.

**Rollout status: complete across every plugin with integration tests** — `documents`,
`saved-views`, and `session-management` were the last three still on `dropSchema: true` against
the shared `public` schema; migrated together, with an already-migrated component test verified as the reference. Confirmed by running the
`documents`, `saved-views`, `session-management` and `acquiring` integration suites concurrently
(`pnpm --filter <these 4> --no-bail test:integration`) — the actual risk this decision exists to
prevent (cross-plugin, not just cross-file, DDL races against one shared `mivend_test` database)
is what this run exercises, not just each plugin in isolation.

**Migration-drift guard** (`migrations-match-entities.int.test.ts`, about 1-2 minutes, part of `make test-int`): builds a throwaway database by migrations only and fails when TypeORM would still generate a change. A new partial, expression or custom-field index that an entity cannot declare goes into `MIGRATION_ONLY_INDEXES` in that test, with a reason.

**Hand-mirrored Vendure columns.** Harnesses that mirror Vendure tables by hand must not drift from production:
`apps/server/src/__tests__/unit/harness-custom-field-columns.test.ts` fails when a `customFields*` column used in
any test no longer matches a custom field defined in production code. Columns of Vendure's own tables (for example
`shipping_line`) change only with a Vendure upgrade and are not guarded; recheck the mirrors when upgrading.

## Mocking strategy

Allowed to mock: external payment provider, ERP adapter, transport boundary, SMTP, file storage,
third-party HTTP API, time, id generator.

Never mock, in a component test: the internal application service under test, its repository,
the transaction boundary, the processor under test, entities/core domain rules.

Forbidden: a test that is 100% mocks, asserting only that one mock called another.

## Worker testing

Never wait on a real scheduler interval. A worker is split into: scheduler/queue wiring, sweep,
claim-batch, processor, lifecycle transitions — each independently invocable in tests. Tests must
be able to: call sweep directly, process a specific batch, control time, simulate a failure,
verify retry, verify recovery, verify concurrency (real concurrent calls, not two sequential
ones). Production BullMQ wiring gets one separate, minimal integration check — not exercised by
every component test.

## Retry/backoff testing

Never assert a retry/backoff outcome by racing the real delay against a fixed wall-clock
`waitFor`/timeout — under `make test-int`'s full parallel run (all plugin suites plus
Postgres/RabbitMQ sharing the host) that margin can shrink enough to flake with no code change
(issue #213, `sync-cycle.test.ts`'s poison-message test). Make the delay itself injectable (e.g.
a `retryBaseDelayMs`-style option, defaulting to the production value) and have the test pass a
near-zero value, so the real retry/backoff/DLQ code path still runs, just on a millisecond
timescale instead of seconds. Same principle as "Worker testing" above (never wait on a real
scheduler interval) — applies equally to a RabbitMQ/Kafka consumer's nack-and-requeue backoff.

## Fixtures, factories, builders

- Factories build minimally valid objects; builders explicitly override the fields relevant to
  the scenario. No large hidden default state.
- Scope values and external ids are visible in the test, not buried in a factory default.
- External ids are deterministic; time is controlled; random data only with a fixed seed.
- One factory does not construct half the system (e.g. a counterparty factory does not also
  create branches, orders, and payments).
- Helpers exist for the recurring scope-isolation pair: target scope / foreign scope / same
  external id / different ownership.

Location: `packages/shared/src/testing/` for genuinely cross-plugin helpers (id generators, time
control, DataSource/schema bootstrap); plugin-local factories stay inside that plugin's
`src/__tests__/` — do not promote a plugin-specific factory to `shared` until a second plugin
actually needs it.

## Assertions

Custom assertions only for real, repeated architectural checks: foreign-scope record unchanged,
business-data+outbox present/absent atomically, inbox lifecycle state, side effect happened
exactly once, projection matches its event set, record carries an external reconciliation
reference. A custom assertion must not hide significant logic — failure messages stay readable.

## E2E strategy

Critical routes only: login + trading-point selection, product search + cart, order creation,
approval/confirmation, payment, proforma invoice/payment display, branch/counterparty access rights, one
central-branch sync flow, one redelivery scenario, one recovery-after-transient-failure scenario.

Requirements: no duplicated business rules (those live at lower levels), stable seed data,
isolated cart/session per test, no inter-test ordering dependency, trace/screenshots/logs kept on
failure, no fixed `waitForTimeout` sleeps, a minimal smoke subset runnable in CI, heavy E2E in a
separate workflow if runtime requires it.

### Checkout credit and proforma groups

`packages/e2e/storefront/checkout-credit/` (checkout forms x credit-limit states, negative paths) and
`packages/e2e/storefront/proforma-organizations/` (proformas per organization, versions, PDF); see
`docs/e2e-testing.md`.

### Cart totals group

`packages/e2e/storefront/cart-totals/` (Playwright project `storefront-cart-totals`, `make e2e-cart`)
asserts cart money invariants through the Shop API and the rendered cart/checkout UI: order total ==
sum of lines, discount line == sum of struck-through differences, determinism of identical carts,
stability across reload/re-login. Runs on the throwaway e2e database, never places orders,
and empties the cart after each test. Run it about every 10 commits and after any pricing change.

A minimal `@smoke`-tagged subset (storefront login, storefront order placement, manager order -> confirm -> cancel — see
`packages/e2e/package.json`'s `test:smoke` / `make e2e-smoke`) runs through
`.github/workflows/integration.yml`'s `e2e-smoke` job (manual `workflow_dispatch` with `run_e2e_smoke=true`), booted non-interactively by
`infrastructure/scripts/ci-e2e-smoke.sh` (infra up, build, `make e2e-smoke`). The older two-test set was verified green end to
end (run `29812146992`, 2026-07-21, after 11 attempts that fixed 7 boot-path bugs, see "Known technical debt" below); the
current set (with the manager order -> confirm -> cancel test) has not run in CI yet. It becomes a per-PR gate (drop the `if` on
the job) only after two green `workflow_dispatch` runs on the current set; the full suite stays out of CI (night run, below).

## E2E groups

A group is one theme (an entity type, a page set, or a backend/endpoint set) that maps to a folder or a common
filename prefix of specs and runs in isolation. The registry (name, covers, args) is in `docs/e2e-testing.md`
"E2E groups registry"; a new spec goes into an existing group's folder or adds a row there.

- Every issue with e2e work names its group(s) for `make e2e-dev` and, where relevant, `make e2e-integration`.
- Implementers run only their group(s): `make e2e-group G=<name>` / `make e2e-integration-group G=<name>`.
- Several groups for one change: `make e2e-groups G="<name> <name>"` runs them on one stack (boot and seed paid once) and fails if a group leaves reservations or placed orders behind (`docs/e2e-testing.md`).
- Day stage (before a release, after the audit): `make e2e-day [BASE=<ref>]` runs the groups the diff touches (`infrastructure/scripts/e2e-map.sh`) plus the `smoke` group (storefront order, manager order -> confirm -> cancel) on one stack. `make e2e-day DRY=1` prints the groups only. Groups that only check role-based display (`visibility-storefront`, `visibility-manager`, `category-visibility`) and `manager-resilience` stay in the night set (`E2E_NIGHT_ONLY_GROUPS`); access is covered at the lower level by `make test-access`.
- Night run: the full suite (`make e2e-night`, about 23:00) as `E2E_SHARDS` (4) shards, `E2E_NIGHT_PARALLEL` (2; 4 only on an idle host) stacks at once, each on its own ports (`E2E_PORT_OFFSET`, 10 per slot), database and `.auth` directory, under the e2e lock. A full `make e2e-dev` (sequential shards) or `make e2e-integration` runs only on an explicit owner request. A session never asks other sessions to stop their work for an e2e run.
- `E2E_BUILT=1` runs the stack on built artifacts (server `tsc` output, `vite build` portals served by `vite preview`) instead of ts-node and dev servers; the build happens once per source hash and parallel shards wait for it. The storefront is built non-production on purpose, so its demo-only pages and stub payment buttons that the specs drive exist. Measured on a 2-stack pair: about 1.75 times faster than dev mode. Dev mode stays the default. Run it only in your own worktree: the build writes `apps/server/dist` and the portals' `dist` of that tree.
- Every red result of the night run is turned into the lowest-level test that catches it (unit, integration, access), not another e2e.
- `e2e-integration` runs still announce any contour restart first.
- Exception to the 30-minute run limit: the `category-feed` group waits for manual ERP-owner steps (per-step bounds 15/40 min, test timeout up to 125 min); run it with the owner at hand.

## Screenshots

Screenshots for an audit are taken in mock-only mode by default: `make shots-mock TREE=<path> SCRIPT="<file.mjs>"`
runs the shot scripts against the tree's manager and storefront dev servers with the Admin/Shop API mocked in the browser
(no server, no database, no e2e lock, seconds). A seeded e2e stack is only for shots that need real server behaviour;
real-data views use the integration contour in env mode (it may be seeded for development checks, `docs/environments.md`).
Procedure: `.claude/skills/screenshot-stack/SKILL.md`.

## E2E parallelism

Playwright runs one worker by default; `infrastructure/scripts/e2e-playwright.sh` runs every `make e2e-*` invocation in
two passes on the same stack: tests tagged `@read-only` on `E2E_PARALLEL_WORKERS` workers (default 3 on the 8-core
shared box), then all remaining tests on one worker. The passes never overlap, so a writer never runs beside a reader.

A test may carry `@read-only` in its title only if it changes no data another test reads or writes: no order, cart,
reservation, proforma invoice, setting, role, session or catalog override created or changed by it, and no dependency on
state an earlier test of the same file leaves behind. A `beforeAll`/`beforeEach` that creates data makes its whole `describe` a
writer: with several workers each one would run its own copy (the dashboard filter chips create an order in `beforeAll`). Browser
contexts of a read-only test are its own, so `storageState` reuse is fine. Currently tagged: the manager specs that only
open pages (`dashboard` KPI cards and panels, `orders-list`, `order-detail` layout, `order-create-picker`, `discounts`,
`proforma-invoices-payments`, `team`, `mobile-nav` except the FAB draft, `customers` list/detail reads,
`customer-history-filters`, `pagination-scroll`). Writers stay serial: anything that places, confirms or cancels orders,
edits trading points, roles, users, sessions or the category tree, and all storefront specs (they share one cart and one
storage state). The `visibility/` projects are read-mostly but some specs change category overrides, so they are not
tagged. Raise `E2E_PARALLEL_WORKERS` only after measuring the load of other sessions on the box.

## CI

Target pipeline: lint → format check → type check → unit → integration → component → contract →
E2E smoke, with a separate heavier E2E workflow if needed. Coverage is a diagnostic signal, not a
goal — no blanket high coverage threshold without analysis. Retries apply only to genuinely
infrastructure-flaky steps, never to mask a real bug.

**Actual shape (2 jobs, not 6+)**: `.github/workflows/ci.yml`'s `lint-and-typecheck` job covers
lint/format/typecheck; its `unit-tests` job runs `pnpm test` (unit + contract — contract tests
need no DB/infra, so they're already part of the unit vitest run) with a second, explicitly
labeled step that re-runs just the contract subset for a distinctly named pass/fail in the
Actions log. `.github/workflows/integration.yml`'s `integration` job runs the full
`test:integration` across every plugin (integration + component together — both need the same
Postgres/RabbitMQ, so there's no isolation reason to split them), with a second, explicitly
labeled step that re-runs just the existing component suite (`plugin-reservation`) the same way. `e2e-smoke` is a separate job, manual until two green runs of the current set (see
"E2E strategy" above).

**Why not 4-6 fully separate jobs, one per level, matching the target pipeline literally**: as of
this writing there is exactly 1 contract suite and 2 component suites in the whole repo (`git
grep` them if that's changed since). A dedicated job means a dedicated Postgres/RabbitMQ
service matrix and its own startup cost, paid on every push, for 1-3 files — the same "don't add
abstractions before real repetition" rule this project applies everywhere else in `AGENTS.md`
applies to CI structure too. The chosen shape (extra labeled _steps_ within the existing 2 jobs,
re-running the same subset a second time under its own name) gets the actual goal — a level's
pass/fail is visible on its own in the Actions log, not buried inside a generic "tests passed" —
at effectively zero extra infra cost, accepting a few seconds of redundant re-execution instead.
**Revisit this decision once component or contract suite count grows enough that a dedicated job
(and its own service matrix) pays for itself** — there's no fixed threshold, use judgment at that
point the same way this decision was made.

## Mutation testing

Selective, not blanket: payment distribution, scope predicates, state-transition guards, overlap
algorithms, idempotency decisions, reservation/availability calculations, ownership rules. Start
with a pilot on one small module before deciding whether to expand.

**Pilot run and conclusion**: StrykerJS (`@stryker-mutator/core` + `@stryker-mutator/vitest-runner`,
root devDependencies — not added to any single plugin's own `package.json`, since
`@stryker-mutator/vitest-runner` requires `vitest >=2.0.0` and several plugins, including
`plugin-acquiring`, still pin their own `vitest ^1.0.0`/`1.6.x`) against
`plugin-acquiring/src/idempotency.service.ts` — chosen as a genuine idempotency-decision module
this same testing-architecture pass had just found a real, previously-untested concurrency bug in
(see `idempotency.service.ts`'s `claim()` and `idempotency.int.test.ts`). Config: `stryker.config.mjs`
at the repo root, `mutate` scoped to that one file, driven through the root `vitest.config.ts`
(`make mutation-pilot` / `pnpm mutation:pilot`).

Result: 81 mutants, 14 killed, 10 survived, 57 "no coverage" — a low headline score (~17%), but
**every one of the 10 survivors is a branch this project deliberately tests at the integration
level, not unit level** (the `claim()` outcome branches for `'conflict'`/`'in-progress'`/
`'completed'`, and the `POSTGRES_UNIQUE_VIOLATION` constant's real-error-code path) — confirmed
against `idempotency.int.test.ts`, which does kill all of them when run separately. None of the
survivors represent an actual undetected regression; the pilot instead validated that the
level-placement decision (`docs/testing-strategy.md`'s "minimum sufficient level" rule) was
correct, not sloppy.

**Cost/usefulness verdict**: mutation testing at the _unit_ level alone gives a misleading score
for any module whose real coverage is split across unit + integration levels by design — which,
per this project's own placement rule, is the common case, not the exception. Getting a
meaningful score would require running Stryker against a live-Postgres integration config too
(this pilot's config deliberately does not — no CI infra wiring, no live DB dependency for an ad
hoc mutation run), which raises the real cost (run time was already ~1 minute for one 90-line
file/81 mutants; a live-DB integration run would add infra startup and per-mutant DB isolation
overhead on top). **Decision: keep it as a manual, ad hoc tool for a developer to run against one
module they're actively hardening (`make mutation-pilot`) — do not wire it into CI, do not set a
blanket score threshold, and do not expand it to more modules automatically.** Revisit only if a
specific module's tests keep passing through a real regression that mutation testing would have
caught — the general pattern-level candidates listed above remain valid targets for that
narrower, deliberate use, one module at a time.

## Definition of done

A change is not done until:

- Applicable risks are identified and a test plan exists (see the `test-design` skill).
- Tests are added at the minimum sufficient level for each risk.
- Positive and necessary negative cases are covered.
- Data isolation is checked for any scoped operation.
- Idempotency is checked for any repeatable/async flow.
- Retry and recovery are checked for any worker/integration touched.
- Atomicity is checked for any related-write pair (e.g. business data + outbox).
- Contract is checked when an external boundary changes.
- No unjustified duplication across levels.
- Tests are isolated and reproducible (no run-order dependency, no fixed sleeps).
- Targeted tests pass, then the required Makefile commands pass.
- Deliberately uncovered risks are called out, with a reason.

## Commands

- `make test` — unit tests, offline.
- `make test-int` — integration/component/contract tests (starts infra via `make up`).
- `make test-access` — access integration matrix on a throwaway server and database (about 4 min).
- `make bench-pricing` — pricing benchmark (see "Pricing benchmark"); manual, never in CI.
- Lint also forbids importing `pg`/`pg-pool` in plugin source (outside tests): direct connections miss the UTC parser and session zone pinned in `apps/server/src/pg-utc.ts`.
- Lint forbids reads that can return every row of a table (`bounded/no-unbounded-query`, `eslint-rules/no-unbounded-query.js`): `find`/`findBy` without `take`, query builder chains ending in `getMany`/`getRawMany`/`getManyAndCount`/`stream` without `take`/`limit`, raw `SELECT` (`.query(...)` and `ctxQuery(...)`) whose outermost statement does not end in `LIMIT`/`FETCH FIRST`. The rule only sees SQL written as a literal, a template or a single-assignment variable in the same scope; SQL built any other way (a helper's return value, concatenation) is not checked. A template ending in an interpolated fragment after an identifier (`... FROM t ${fragment}`) is assumed to carry the limit and is not flagged. Keyed-lookup exemptions apply only to the outermost `WHERE`, not to subselects or CTEs. Lookups by primary key or `erpId` (also raw `WHERE id|erpId|externalId = $n`) and queries that already bound the chain (`take`/`limit`, even through a variable) pass. An exception is a comment above the statement, `// unbounded-ok: <reason>`, where the reason names the bound (placeholders such as `todo` are rejected). It is legitimate for a registry or reference table with a hard small upper bound (name it), for rows of one parent with a natural small bound, and for a one-off or background job with the chunking noted; never for a user request path on a large table. `// unbounded-ok: TRACKED #<issue> <reason>` marks a known gap that needs a product decision and is removed when the issue is resolved.
- Bounded reads (#350): a read is accepted when it has `take`/`limit` (literal at most 1000, larger is rejected), goes through the shared helpers in `packages/shared/src/bounded-read.ts`, or is a keyset batch. `getManyBounded`, `getRawManyBounded`, `findBounded` and `ctxQueryBounded` read ceiling + 1 rows and throw `QueryTooLargeError` (GraphQL code `QUERY_TOO_LARGE`, message "The request is too large. Contact the developers.", `ceiling` in extensions) instead of truncating; nothing relies on logging. `keysetBatches`/`readAllByKeyset` read a whole set in fixed `id > last` batches. The manager and storefront API clients show a localized message for the code (the manager adds the `x-request-id` response header when present). A background job that hits the error simply fails and is retried or reported by the job queue; there is no silent partial result. The raw SQL check is a heuristic (a regex for a trailing `LIMIT`/`FETCH FIRST`), not a parser. The legacy `// unbounded-ok:` marker is still accepted but ratcheted: `eslint-rules/unbounded-ok-baseline.json` holds the committed count and `eslint-rules/__tests__/unbounded-ok-ratchet.test.ts` fails when the count differs, so removing a marker lowers the baseline in the same commit and the number can only go down. Reference conversion: `CounterpartyService.findVisible` with `counterparty-bounded-read.int.test.ts` (one row over the ceiling throws, exactly at the ceiling passes).
- `make ci` — the push CI pipeline (lint, format, type check, unit, contract) on a clean HEAD checkout with an empty pnpm store; run before pushing.
- `make e2e-dev` — Playwright E2E on its own throwaway stack and database (needs no `make dev`).

## Pricing benchmark

`make bench-pricing` (`packages/plugins/erp-integration/src/__tests__/bench/`) builds a synthetic catalog
(100,000 products, two price types) in a throwaway schema of the test database and times: a catalog page of
100 variants (per-variant and batch lookups), the cart/order price preload for 60 lines, a 5,000-variant bulk
price read, and `PriceStreamHandler` ingest of 2,000 events (half inserts, half updates). The price-type lookup
(`findPriceTypeByExternalId`) is stubbed, so ingest numbers exclude the real price-type query. Set `BENCH_OUT=<file>`
to append the results. Use it before and after any change to how price entries are stored or read; a read path
may not be slower than the baseline beyond noise (compare medians and minimums of back-to-back runs, the host
is shared), and ingest may not be slower. It never touches a contour database and is not part of CI.

Result for #297 (keyed by product ERP id), 100,000 products, back-to-back runs, median / min ms (events/s for ingest):

| Path | Before (variant key) | After (product ERP id key) |
| --- | --- | --- |
| Catalog page, 100 variants, per-variant lookups | 59-60 / 38-40 | 48-60 / 36 |
| Catalog page, 100 variants, batch | 4.6-4.7 / 2.3-3.0 | 4.6-5.7 / 2.9 |
| Cart/order preload, 60 lines | 6.6-8.5 / 2.6-4.8 | 5.1-7.2 / 3.3-4.9 |
| Bulk read, 5,000 variants | 73-77 / 58-68 | 78-83 / 67-70 |
| Ingest, 2,000 events | 67-73 events/s | 222-281 events/s |

`getForVariants` has two shapes (`PER_VARIANT_LOOKUP_MAX` = 500). At 100,000 products both plan as nested loops for
100 ids (`EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF)`, execution 1.3 ms with `LATERAL ... OFFSET 0`, 0.9 ms plain):

```text
=== LATERAL OFFSET 0, 100 ids          === plain join, 100 ids
Nested Loop                            Nested Loop
  -> Nested Loop                         -> Nested Loop
       -> Index Scan product_variant_pkey     -> Index Scan product_variant_pkey
       -> Index Scan product_pkey (x100)      -> Index Scan product_pkey (x100)
  -> Memoize                             -> Index Scan price_entry (productExternalId, priceTypeCode) (x100)
       -> Index Scan price_entry (x100)
```

For 5,000 ids the `LATERAL` shape stays a nested loop (77 ms: 5,000 `product_pkey` probes), the plain join becomes a hash
join with a sequential scan of `product` (58 ms). On a 20,000-product table the planner chose the hash join even for
100 ids (6 ms against 1.4 ms), which is why the small-list shape pins the lookups; at 100,000 the pin is neutral.

## Diagnosing failing tests

- Unit failure: no infra involved — reproduce with `pnpm --filter <pkg> vitest run <file>` after
  `make down` is irrelevant; check the assertion and the fixture data first.
- Integration/component failure: check `make up` actually succeeded (`docker ps`); a
  cross-file DDL race shows up as a Postgres error unrelated to the assertion — see the
  schema-per-file rule above before assuming a logic bug.
- Intermittent failure with no code change in the area, specifically around a retry/backoff/
  timeout assertion: suspect a real-time race against `make test-int`'s full parallel load
  before suspecting a real defect — see "Retry/backoff testing" above.
- E2E failure: check the Playwright trace/screenshot artifact first, not the assertion message —
  most failures are stale auth state, seed drift, or a missing seed record in `seed-erp.mjs`/the e2e fixtures, per
  `docs/e2e-testing.md`.

## Known technical debt

Honest inventory as of this pass through the testing-architecture task (not a call to action —
some of these are deliberate, some are real gaps worth tracking). Update this list as items are
closed or new ones are found; don't let it silently go stale.

- ~~`packages/storefront`'s typecheck was broken on `main`~~ **Fixed.** 6 real errors across
  `HomePage.vue`, `FavoritesPage.vue`, `ProductListView.vue`, `SettingsPage.vue`: two genuinely
  unused declarations (`ProductListView.vue`'s `handleToggleFavorite` took an unused `variantId`
  param — the function already derives it from the item it's given; `SettingsPage.vue`'s unused
  `useRouter()`), one wrong-generic-idiom bug (`FavoritesPage.vue`'s `toCard` typed its param as
  `ReturnType<typeof favoritesStore.items>[number]` — `items` is a `Ref<FavoriteItem[]>` _value_,
  not a callable, so `ReturnType<...>` was never valid; fixed by importing `FavoriteItem` and
  using it directly), and one composable return-type bug (`useWidgetProducts.ts` declared
  `items`/`loading` as `ReturnType<typeof ref<T>>`, which resolved to `Ref<T | undefined>` instead
  of `Ref<T>` — fixed by typing them as plain `Ref<T>`, which is what `ref<T>(initialValue)`
  actually, always returns). `vue-tsc --noEmit` and the real `vite build` are both clean now.
- ~~`e2e-smoke` had never actually been run in CI~~ **Fixed — verified green** (see "E2E strategy"
  above for the run reference). It took 11 iterative `workflow_dispatch` attempts to get there,
  each surfacing one real, previously-unknown bug in the boot path — a useful reminder that "we
  wrote a CI script" and "the CI script actually works" are different claims until the second one
  is checked for real: 1. `integration.yml`'s "Build plugins" step ran unscoped `pnpm build` (the whole monorepo,
  including `manager`/`storefront`, neither of which integration tests touch) — scoped to
  `pnpm --filter '!@mivend/manager' --filter '!@mivend/storefront' -r build`. 2. `manager`'s `ApprovalsInboxPage.stories.ts` had a genuine circular return-type annotation. 3. Neither the CI `postgres:16` service nor a genuinely fresh local Postgres volume ever created
  the `uuid-ossp` extension several entities' `uuid_generate_v4()` id default needs — fixed
  centrally in `createTestSchema()` (`packages/shared/src/testing/postgres-test-schema.ts`). 4. `reserve-order.concurrency.test.ts` was missing `rawConnection` on its shim (same class of
  bug as the `InboxService`/`IdempotencyService` fixes earlier in this doc), which then exposed
  `ReservationService.setOrderReservationState`'s raw SQL hardcoding the production table/
  flattened-customField-column names (`FROM "order"`, `"customFieldsReservationstate"`) — no
  test fixture could ever satisfy that; fixed by replacing the raw SQL with a normal
  `repo.findOne()` re-read through the same entity-mapped repository the rest of the method
  already uses. 5. `approval-request.concurrency.test.ts`'s "exactly one of two concurrent decide() calls
  succeeds" wasn't reliably forcing real read/write overlap against a fast local Postgres (the
  first call's whole read→write chain could finish before the second call's read even started
  — genuinely sequential, and "both succeed" is the _correct_ outcome for that case, not a
  bug — verified separately that the service's own optimistic-lock guard is correct via a
  forced-simultaneous-read harness). Fixed with an explicit read-race barrier
  (`armReadRaceBarrier`) that holds every `findOneOrFail` call until all expected callers have
  read, so the write phase always starts from a genuinely concurrent, same-version read. 6. `ci-e2e-smoke.sh`: `dotenv -e ...` resolved to the ubuntu runner's own pre-installed Ruby
  `dotenv` gem (shadowing the project's `dotenv-cli` npm package), which doesn't support `-e`
  and crashed instantly — but backgrounded, so `set -euo pipefail` never saw it, and the script
  just hung on a port that would never open. Fixed by calling `pnpm dev:central` (forces
  `node_modules/.bin` resolution) instead of the raw binary; also replaced every unbounded
  `until curl ...; do sleep 2; done` wait with a bounded `wait_for_url` helper so any _other_
  future background-process failure fails loudly within minutes instead of hanging for the
  workflow's entire default timeout. 7. `ci-e2e-smoke.sh` never built plugins/shared before starting the server — `ts-node-dev`
  `require()`s each `@mivend/plugin-*` package directly (via its `dist/index.js`), it does not
  transpile workspace dependencies on the fly the way Vite does. Fixed by adding the same
  scoped build step `integration.yml` already has. 8. `apps/server/.env.central` is gitignored (only `.env.*.example` variants are committed), so
  it never exists on a fresh checkout — `dotenv-cli` silently no-ops on a missing file, so none
  of the expected env vars were ever set, and Vendure's own hardcoded fallback
  (`process.env.DB_NAME ?? 'mivend'`) pointed at a database that was never created. Fixed by
  seeding `.env.central` from its `.example` (a real, working drop-in — same dev-only
  credentials `docker-compose.dev.yml` itself already hardcodes) when missing. 9. `plugin-documents`' `PdfBrowserService` launches a real Chrome via puppeteer at server
  bootstrap; a missing browser crashed the whole Nest bootstrap, not just PDF generation.
  `puppeteer`'s postinstall (which normally downloads Chrome) didn't run on the fresh runner —
  fixed by installing it explicitly (`pnpm --filter @mivend/plugin-documents exec puppeteer
browsers install chrome`). 10. The custom `infrastructure/docker/postgres/entrypoint.sh` raced its own `ALTER USER postgres
WITH LOGIN` against `/docker-entrypoint-initdb.d/01-create-test-db.sql`'s own `ALTER USER`
  statement — the official postgres image's two-phase startup only binds its _temp_ init
  instance (the one running init scripts) to the unix socket, never TCP, but this
  entrypoint's wait loop connected via the default unix-socket path, which succeeds during
  the temp phase too. Two concurrent `ALTER USER` statements on the same `pg_authid` row
  produced "tuple concurrently updated", aborting the whole official entrypoint (a fatal
  error in an init script kills the container) — only diagnosable at all once a "dump
  container logs on failure" step was added, since `docker compose up -d` never streams
  container stdout. Fixed by waiting on `pg_isready -h 127.0.0.1` (forces TCP) before this
  entrypoint's own commands run, which structurally can't observe the temp phase at all.

                    Deliberately **not** flipped to run on every PR despite being green now — see "E2E strategy"
                    above for the reasoning (cost vs. benefit for 2 tests) and the re-run command.

- **CI has 2 jobs with labeled subset-steps, not 4-6 fully separate jobs** — deliberate, see the
  CI section above for the full reasoning and the revisit condition.
- **Mutation testing is ad hoc only (`make mutation-pilot`), not in CI** — deliberate, see the
  "Mutation testing" section above.
- **Contract-test coverage is one boundary (`plugin-sync`'s RabbitMQ envelope) out of several documented candidates** (GraphQL schema/
  generated operations, `plugin-sync`'s central/branch sync formats beyond the envelope schema
  itself). Extend opportunistically when touching those boundaries, per the `test-design` skill —
  not a backlog to clear in one pass. Tracked: `tasks/contract-tests-expansion.md`.
- **"Forbid a production scheduler inside component tests" (one of the "Архитектурные
  ограничения" examples the original task named) has no static enforcement** — only architectural
  practice (workers are split into scheduler/sweep/claim/processor, tests call the processing
  methods directly, never a real `bullmq` `Worker`/`Queue`). No ESLint rule exists for it yet,
  unlike the sibling examples (RabbitMQ/ErpAdapter boundaries, sync-processing-in-webhooks,
  owning-service import boundaries), which are all enforced. Not added speculatively — no real
  violation exists yet to calibrate a rule against. Tracked:
  `tasks/eslint-forbid-scheduler-in-component-tests.md`.

## Test run speed

Unit and integration files share one module cache per worker (`isolate: false`), because importing the Nest/Vendure stack per file was most of the CPU time. A file that mocks a module or writes global or environment state keeps its own cache: the root unit config finds such files by scanning the source (`vi.mock`, `vi.stubGlobal`, `vi.useFakeTimers`, `vi.spyOn`, env or global writes), `erp-integration` splits its integration files by `vi.mock`. A new test needs no registration. If a test passes alone but fails in the full run, look for module state it leaks or depends on. Measure speed by CPU time (`/usr/bin/time`), not wall time, because other sessions share the host.

`make test-changed` is the quick loop while working: unit tests that follow the import graph from the files changed since `origin/main` (`vitest --changed`), integration tests of the changed packages only (`DEPS=1` adds their dependents), and the access matrix only with `ACCESS=1` (it takes minutes; the full run covers it). A root-level change (configs, Makefile, root `package.json`) runs unit tests in full and integration tests in every package. `DRY=1` prints the plan, `BASE=<ref>` changes the base. Plugin `dist` is rebuilt before the integration step. Changes under `infrastructure/scripts` are outside this loop (their script tests run in `make test`). It does not replace the full `make test`, `make test-int` and `make test-access` before audit and release.
