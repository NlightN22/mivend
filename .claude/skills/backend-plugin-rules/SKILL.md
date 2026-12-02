---
name: backend-plugin-rules
description: Mandatory rules for writing or changing any Vendure plugin under packages/plugins/ — plugin layout, inter-plugin communication, business-data-in-DB rule, server-side pagination, REST/Swagger DTOs, and the accumulated Vendure-specific gotchas. Read before creating a new plugin, adding a resolver/service, or touching a list/pagination query.
---

# Backend plugin rules

## Vendure rules

**Never modify Vendure core.** No edits to `node_modules/@vendure`. All customization is done through plugins.

If Vendure does not support something natively — build a plugin.

---

## Plugin structure

Every plugin is a standalone npm package. Every plugin follows this layout exactly:

```
packages/plugins/<name>/
├── src/
│   ├── <name>.plugin.ts      # VendurePlugin class — entry point only, no logic
│   ├── <name>.service.ts     # Business logic
│   ├── <name>.resolver.ts    # GraphQL resolvers — no business logic here
│   ├── entities/             # TypeORM entities (one file per entity)
│   ├── api/                  # GraphQL schema extensions (.graphql files)
│   └── types.ts              # Plugin-specific TypeScript types
├── index.ts                  # Public exports only — re-exports from ./src/...
├── tsconfig.json             # extends ../../../tsconfig.base.json, outDir: ./dist, rootDir: .
└── package.json              # main: ./dist/index.js, types: ./dist/index.d.ts
```

**`package.json` required fields:**

```json
{
    "main": "./dist/index.js",
    "types": "./dist/index.d.ts",
    "scripts": {
        "build": "tsc",
        "dev": "tsc --watch"
    }
}
```

`"dev": "tsc --watch"` is kept for standalone/manual debugging of a single plugin (see the Dev process management section) but is **not** what runs in the normal `make dev` flow — see "Monorepo `dist/` and dev watching" below for the actual mechanism (TypeScript Project References, one shared `tsc -b --watch` process for all plugins).

**`index.ts` required pattern** — always re-export via `./src/`, never `./`:

```typescript
export { MyPlugin } from './src/my.plugin';
export { MyService } from './src/my.service';
```

**Why:** Node resolves `@mivend/plugin-x` → `dist/index.js`. The root `index.ts` compiles to `dist/index.js` and re-exports from `dist/src/...`. Without a root `index.ts`, there is no `dist/index.js` and the server crashes at startup with `Cannot find module`.

Rules:

- Plugin options are passed through the `VendurePlugin` options object — not via environment variables directly.
- All TypeORM entities have explicit `@Column` type annotations. Never rely on TypeScript type inference for columns.
- If a service file exceeds 300 lines, split it into focused sub-services.

---

## Inter-plugin communication

### Synchronous dependency (Plugin A needs Plugin B's service)

Use standard NestJS `exports` / `imports` — `@VendurePlugin` supports both fields officially.

**Plugin B — exports its service:**

```typescript
@VendurePlugin({
    providers: [CounterpartyService],
    exports: [CounterpartyService],
})
export class CounterpartyPlugin {}
```

**Plugin A — imports Plugin B and injects the service:**

```typescript
@VendurePlugin({
    imports: [CounterpartyPlugin],
    providers: [ErpImportService],
})
export class ErpImportPlugin {}

// ErpImportService constructor:
constructor(private counterpartyService: CounterpartyService) {}
```

Make sure the consuming plugin also lists the imported plugin in the app's `plugins` array in `vendure-config.ts` — order matters if there are init-time dependencies.

### Asynchronous / decoupled communication

Use Vendure's `EventBus`: one plugin publishes an event, another subscribes. This is the right pattern for plugin-sync and any flow that must not block the caller.

### What not to do

- `TransactionalConnection.rawConnection.getRepository(Entity)` — bypasses service layer and business logic; breaks when the owning plugin changes its schema.
- `ModuleRef.get(token, { strict: false })` — undocumented NestJS hack that bypasses module boundaries; not Vendure-idiomatic.
- Importing internal files from another plugin (e.g. `import { CounterpartyService } from '../counterparty/src/...'`) — only import from the plugin's public `index.ts`.

### Monorepo `dist/` and dev watching

Each plugin has `"main": "./dist/index.js"`. When Plugin A imports from `@mivend/plugin-b`, Node.js resolves `dist/index.js` — not `src/`. If `dist/` is stale or missing an export, the import arrives as `undefined` at runtime (TypeORM throws `No metadata for "undefined"`).

**In dev, all plugins are built by a single `tsc -b --watch` process** (TypeScript Project References), not by N independent `tsc --watch` processes — one per plugin. This is started automatically by `make dev` via `pnpm dev:plugins` (`tsc -b packages/plugins/tsconfig.json --watch`). Changes to any plugin are compiled to `dist/` immediately; `ts-node-dev` picks them up on the next server restart.

**Why not N independent `tsc --watch` processes (the old setup)**: each `tsc --watch` process loads and caches the _entire_ type graph of its dependencies independently, and `@vendure/core`'s type graph (TypeORM + GraphQL + NestJS) is heavy — with 10 plugins that's 10 full copies of that graph in memory simultaneously, which has caused real OOM/VPS crashes. It's also a **correctness bug, not just a memory cost**: an independent `tsc --watch` on plugin A has no visibility into plugin B's source changes — it only rebuilds when _its own_ watched files change, so it can silently keep serving a stale `dist/` for a dependency that was just edited, until some unrelated trigger causes it to rebuild. A single `tsc -b --watch` knows the full dependency graph and rebuilds dependents automatically when a dependency changes, in one process, sharing one compiler instance.

**When adding a new plugin that depends on another `@mivend/plugin-*` package**:

- Add `"composite": true` to the new plugin's `tsconfig.json` `compilerOptions` (required for it to participate in project references — every plugin's `tsconfig.json` already has this).
- Add a `"references"` array pointing at each `@mivend/plugin-*` dependency's directory, e.g. `"references": [{ "path": "../counterparty" }]` — this must mirror the plugin's actual `package.json` dependencies exactly, or `tsc -b` won't know to rebuild it when that dependency changes (silently reintroducing the stale-`dist/` bug this setup exists to prevent).
- Add the new plugin's directory to the `"references"` array in `packages/plugins/tsconfig.json` (the root aggregator) — a plugin missing from this list is never built by `tsc -b --watch` at all.
- A plugin with **no** `@mivend/plugin-*` dependencies still needs `"composite": true` but no `"references"` entry of its own (see `customer-pricing`/`cross-reference`/`erp-order`/`popular-products`/`price-entry`'s `tsconfig.json` for the pattern).

---

## Business data must live in the database

**Never hardcode business values in code** — no hardcoded enums, no hardcoded lists of types, statuses, categories, or any other domain data.

If it can change without a code deploy, it belongs in the database.

Examples of what must be in the database (not code):

- Price types (RETAIL, WHOLESALE, etc.) — loaded from ERP
- Reservation statuses — stored as varchar, interpreted by service layer
- Payment methods, document types, warehouse codes

Define TypeScript union types or `as const` arrays **only** for internal technical states that are truly fixed by the application logic (not by the business). When in doubt, put it in the database.

---

## Files live only in the object store

Application files (PDFs, scans, uploads, generated files) are stored only in the S3-compatible object store, never on
a local or shared volume, and no env variable, option or compose volume names a file directory. Use the shared
helper from `packages/shared/src/object-store.ts`, keep objects private in the private files bucket (never the asset bucket) under a uuid key and serve them only after the
access check. Details and test expectations: `.claude/skills/object-store-files/SKILL.md`.

## Pagination

**Every list that filters or sorts uses the shared list filter engine (`packages/shared/src/list-filter-engine.ts`)** with a per-list field whitelist (see `counterparty-list-query.ts`); extend the shared engine if a feature is missing, never add a second engine.

**Every list that can grow unboundedly over time must be paginated server-side from day one.** "Fetch everything, then filter/paginate in application code or on the frontend" is a recognized antipattern, not a defer-until-scale concern — see `docs/ai/PROJECT_CONTEXT.md`'s "Approvals inbox: real server-side pagination" (2026-07-14) for the real incident this rule comes from: `myApprovalsInbox` had no pagination at all, loaded every pending `ApprovalRequest` company-wide on every call, and filtered in JS.

**A list is exempt only if it is genuinely, structurally bounded** — not "small today." Judgement call at planning time, not a blanket rule:

- Exempt: a fixed small set (e.g. the 6 seeded manager-portal roles, a customer's own trading points, localStorage-backed favorites).
- Not exempt: anything keyed by orders, customers, documents, approval requests, audit/version history, or any other row that accumulates over the business's lifetime — even if the seed/demo dataset is small today.

**What "paginated server-side" means concretely:**

- The GraphQL query takes `take`/`skip` (or cursor) args and returns a real paginated shape (`{ items, totalItems }` — see Vendure's own `PaginatedList<T>`), never a bare `[T!]!` for an unbounded list.
- The backend query itself is bounded (`LIMIT`/`OFFSET` or equivalent) — not "the resolver returns everything and the frontend slices it," and not "the resolver loads everything into memory to compute something, then returns the full list anyway."
- If filtering requires per-row business logic that can't trivially be a SQL `WHERE` (e.g. a permission check, a computed eligibility rule), do not default to "load everything and filter in JS." First check whether the rule can be restated as a property of the **caller** (cheap, computable once, pushable into SQL as a bounded `OR`/`IN` list — see `ApprovalRequestService.getEligibleStepPairs`/`buildAwaitingDecisionBracket` for a worked example) before reaching for a new denormalized/materialized table.
- Search/filter fields exposed to the frontend must only cover what the backend query can actually push down. Don't let the frontend imply a search capability (e.g. "search by customer name") that the backend can't honor without loading everything — either make the backend resolve it too, or scope the filter UI to what's real.

**When a single admin list needs to show rows from two structurally different write-side sources** (e.g. a materialized entity with typed columns, plus a workflow/request entity whose business fields live in a JSON-in-`text` payload) — do not try to make one runtime query UNION/join across both. Add a dedicated **read-model/projection entity** instead, written to (never read _from_ by anything but its own service) at exactly the points where the write-side state already changes. This mirrors Vendure's own built-in pattern: `SearchIndexItem` (the search plugin) is a denormalized projection of `Product`/`ProductVariant`, kept in sync by event listeners, never queried by joining the source tables at request time — this project's own `DiscountRegistryEntry` (`packages/plugins/price-entry`) follows the same shape for the `/discounts` registry (see `DiscountRegistryService` — the only file allowed to call `connection.getRepository(ctx, DiscountRegistryEntry)`; every other file must go through its methods). Accept that a projection can briefly lag its source (same tradeoff `SearchIndexItem` makes) — that's a legitimate cost, not a bug, as long as every write path that changes the source also updates the projection.

**Give the browser what it needs without a bulk list (issue #312).** A client picker over a large entity (counterparties, customers, orders) needs a server-side `search` option with a small `take`; per-id names need a by-id or `ids`/`erpIds` filter (inside the access scope); counts need `take: 0`/`totalItems`; sums and "last X per entity" need a server aggregate query. If a manager/storefront screen can only be built by fetching a capped list and filtering, counting or summing it in the browser, add the option or aggregate to the plugin instead. A bounded dictionary in a `.graphql` document must carry a `# bounded: <reason>` line (see `frontend-rules`).

**Never call `getManyAndCount()`/`findAndCount()` directly (ESLint-enforced).** `take: 0` means "no limit" to TypeORM, so a count-only request hydrates every row; page through `getPageAndCount()` from `shared` (`packages/shared/src/paginate-query.ts`), which returns `{ items: [], totalItems }` for `take <= 0`.

**Reference implementations**: `OrdersFilterBar.vue`/`fetchOrdersPage` (`packages/manager/src/api/orders.ts`) for straightforward filter-arg pagination; `ApprovalRequestService.findAwaitingMyDecision`/`findAllInvolving` (`packages/plugins/approval-workflow/src/approval-request.service.ts`) for the harder case of per-row eligibility pushed into SQL via TypeORM `Brackets`/correlated subqueries; `DiscountRegistryEntry`/`DiscountRegistryService` (`packages/plugins/price-entry`) for the read-model/projection case above; `AdminOrderPaymentViewResolver`/`OrderVisibilityService.buildVisibleOrdersQuery` (`packages/plugins/acquiring`/`packages/plugins/erp-order`) for the cross-plugin correlated-subquery case immediately below.

**Real incident — don't repeat this**: `CustomerOrdersTab.vue`'s Unpaid/Partially paid/Cancelled view chips were first (briefly) implemented by fetching the _entire_ customer order list to the frontend (capped at `take: 500`) and filtering/paginating in JS, reasoning "there's no server-side aggregate for this yet." That is exactly the antipattern this section forbids — caught and reverted before merging, not a hypothetical. The actual fix: `state` (Cancelled) was already a plain, real-column filter needing zero backend work; the payment-status buckets needed a correlated SQL subquery against `plugin-acquiring`'s `PaymentAttempt` table, executed with real `skip`/`take` — never a full in-memory fetch. The subquery couldn't live in `plugin-erp-order` (which owns `visibleOrders`) because `plugin-erp-order` can't depend on `plugin-acquiring`: `plugin-acquiring` already depends on `plugin-erp-order` transitively via `plugin-sync`, so the reverse edge is a circular package dependency (confirmed via a real `tsc -b` "Project references may not form a circular graph" error when tried). Resolved by extracting `OrderVisibilityService.buildVisibleOrdersQuery` (the scoped, not-yet-executed query builder) as a public method `plugin-acquiring` can call — `plugin-acquiring` depending on `plugin-erp-order` directly has no cycle — then `plugin-acquiring`'s own `AdminOrderPaymentViewResolver` extends that query with its `PaymentAttempt` subquery and executes it there, in the plugin that actually owns the payment data. **Before reaching for a bespoke resolver+string-enum argument like this, first check whether the property can instead be exposed via Vendure's own `ListQueryBuilder` `customPropertyMap`** (already documented above) so it composes with the existing `filter`/`sort`/`_and`/`_or` on the _same_ query — this incident's shape (the joined data living in a plugin that can't be a dependency of the query's owner) didn't fit that cleanly, but check first before assuming it won't.

**When adding or reviewing any list-rendering page or the query behind it**, check this rule explicitly — it is not automatically covered by lint/type-check/tests. See **[#39](https://github.com/NlightN22/mivend/issues/39)** for the current inventory of tables still needing this fix (audited 2026-07-14).

---

## REST endpoint documentation (Swagger/OpenAPI)

Shop/Admin APIs are GraphQL and self-documenting via introspection — this section only applies to plain `@Controller()` REST endpoints (currently `plugin-erp-import` and `plugin-sync`, called by the ERP integration). These are documented automatically via `@nestjs/swagger`, mounted at `/api-docs` (UI) and `/api-docs-json` (raw OpenAPI document) — see `apps/server/src/main.ts` and issue #28.

**Any REST controller's request body, query params, or response shape must be a class, never a plain `interface`.** `@nestjs/swagger`'s `@ApiProperty()` decorators only produce schema metadata on classes — an interface-typed REST payload compiles fine but silently produces an empty/useless schema instead of a build error, so this is easy to violate by accident.

- Put the DTO class next to the controller that uses it, in a `src/dto/` folder — not mixed into a shared `types.ts` with plain internal interfaces.
- Annotate every field with `@ApiProperty()` (or `@ApiPropertyOptional()` for optional fields), including a `description` when the field name alone doesn't make its meaning obvious.
- If a REST DTO intentionally mirrors an internal type used elsewhere (e.g. a GraphQL input, or a strict discriminated union used internally), keep the DTO in sync by hand — there is no automatic bridge between plain TypeScript types and Swagger-visible classes.
- **Mount any new `SwaggerModule.setup()` call via `bootstrap()`'s `onBeforeAppListen` option, never in a `.then()` after `bootstrap()` resolves.** Vendure calls `app.listen()` internally before returning; NestJS finalizes its routing/fallback-handler chain at that point, so routes registered afterward 404 silently even though the OpenAPI document itself builds with correct schemas. This cost real debugging time once — don't repeat it.

**Whenever a REST endpoint's request/response shape changes, the DTO classes must change with it in the same commit — never left for later.** This includes: adding/removing/renaming a field, changing a field's type or nullability, adding a new variant to a discriminated payload (e.g. a new `ImportRecord` type in `erp-import`), or changing a nested object's shape. A DTO drifting out of sync with the real payload is worse than no DTO at all — it actively misleads external integrators (ERP or otherwise) into building a client against a contract that no longer matches reality, and won't be caught by `tsc` since the DTO and the internal type are structurally independent (see "keep the DTO in sync by hand" above).

Checklist for any change that touches a REST payload:

- [ ] Updated (or added) the corresponding field(s) on the DTO class, with `@ApiProperty()`/`@ApiPropertyOptional()` and an explicit `type` for any nullable/union-typed field (plain `nullable: true` without `type` silently renders as `type: object` — reflect-metadata cannot infer a type from a TS union; this is a real bug class, not a hypothetical).
- [ ] If the payload is a discriminated union (like `ImportRecordDto.data`), added the new variant to both the `oneOf` array and the `discriminator.mapping` in the same place (`packages/plugins/erp-import/src/dto/batch-import.dto.ts`'s `TYPE_TO_SCHEMA`) — one without the other produces a schema that silently omits the new type from the published contract.
- [ ] Regenerated/eyeballed `/api-docs-json` after the change (e.g. `curl localhost:3000/api-docs-json | jq '.components.schemas.<Dto>'`) to confirm the new/changed field actually appears with the right type — don't assume the decorator did what you intended.
- [ ] Scanned the diff for stray non-English text in any new `description`/`example` string (see the Language section) — DTO field descriptions ship in a public-facing document, unlike most internal code comments.

---

## Recurring/periodic work

**Adding, splitting, or reconfiguring a worker process (`apps/server/src/worker*.ts`,
`jobQueueOptions.activeQueues`) is covered by the `vendure-workers` skill, not this section** —
read it before touching any of that; this section is about `ScheduledTask`, a different mechanism.

**Any recurring/periodic plugin work (sweeps, cleanups, polling, retries-on-a-timer) must be a
Vendure `ScheduledTask`, registered via the plugin's own `configuration(config)` hook pushing
into `config.schedulerOptions.tasks`. This is a mandatory requirement, not a preference** — issue
#80/#81 found six plugins that had each independently hand-rolled a raw BullMQ `Queue`+`Worker`
pair with `upsertJobScheduler` for this instead (a real, live pattern that had spread by
copy-paste comment: "mirrors X's own Queue+Worker shape"). That pattern:

- had no process-placement guarantee at all (ran with no `ProcessContext` gate, an audit-confirmed
  landmine for horizontal scaling — see docs/high-availability.md);
- gave **no way to manage it through Vendure's own admin API** — no enable/disable, no run-now, no
  per-task status. Vendure's Job Queue admin API (`cancelJob`, `jobs`, `jobQueues`) does not help
  here either: `cancelJob` is a **cooperative** cancellation of one already-created job instance
  (the job must poll a flag itself; it does not stop a recurring scheduler or kill a stuck
  process), and there is no `runJobNow`/`pauseQueue`/`restartWorker` mutation in that API at all.

**Vendure version: `ScheduledTask`/`SchedulerStrategy`/`DefaultSchedulerPlugin` shipped in
`@vendure/core` 3.3.0** (this project runs 3.7.3, confirmed installed — `node_modules/@vendure/
core/package.json`). Any plugin work targeting an older pinned `@vendure/core` would not have
this API available and must not silently fall back to raw BullMQ — flag that as a blocker instead.

`ScheduledTask` is the actual first-class Vendure mechanism for periodic work and solves both
problems above at once, with zero custom code:

```ts
import { ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

export function createFooSweepTask(options: FooPluginOptions): ScheduledTask {
    const everyMs = options.sweepIntervalMs ?? SWEEP_INTERVAL_DEFAULT;
    return new ScheduledTask({
        id: 'foo-sweep', // must be globally unique across all plugins
        description: 'One sentence a staff member reading the admin panel would understand.',
        schedule: cronEveryMs(everyMs), // never hand-roll `*/${seconds} * * * * *` — see below
        execute: async ({ injector, scheduledContext }) => {
            return injector.get(FooService).sweep(scheduledContext);
        },
    });
}
```

**Always build the `schedule` string via `cronEveryMs(ms)` (`packages/shared/src/scheduled-task-cron.ts`), never a hand-rolled `` `*/${seconds} * * * * *` `` template literal.** Real, confirmed-live bug (issue #80's final audit): a naive seconds-field template breaks for any interval over 60s — croner (the cron lib `ScheduledTask` uses) rejects a step greater than a field's own max (`CronPattern: Syntax error, steps cannot be greater than maximum value of part (60)`) for `*/3600 * * * * *` (session-management's hourly cleanup, `3600_000`ms naively converted). That throw happens inside `SchedulerService.onApplicationBootstrap`, which is **not per-task try/caught** — one bad schedule string crash-loops the entire scheduler bootstrap, in both the server and worker process, taking every other plugin's `ScheduledTask` down with it (confirmed live: neither process ever opened its port on a clean `make dev`). `cronEveryMs` cascades an interval over 60s into the minutes field, then the hours field, so no field's step ever exceeds its own max.

Register it in the plugin's `configuration` hook (same place other plugins already extend
`customFields`/`orderOptions` — see `reservation.plugin.ts`/`sync.plugin.ts` for the established
shape):

```ts
configuration: (config: RuntimeVendureConfig): RuntimeVendureConfig => {
    config.schedulerOptions.tasks = [
        ...(config.schedulerOptions.tasks ?? []),
        createFooSweepTask(FooPlugin.options),
    ];
    return config;
},
```

`apps/server/src/vendure-config.ts` registers `DefaultSchedulerPlugin.init({})` once, globally —
do not add a second scheduler plugin/strategy per plugin. With it:

- **Worker-process-only and DB-locked, automatically.** `DefaultSchedulerStrategy` only executes
  tasks in the worker process (`ProcessContext.isWorker`) and takes a DB lock
  (`ScheduledTaskRecord`) before running — safe even with multiple worker replicas, with no
  `ProcessContext` check needed in plugin code.
- **Full admin-API management for free** — this is the complete, exhaustive set of job-control
  primitives Vendure's native scheduler admin API exposes (`@vendure/core/dist/api/schema/
admin-api/scheduled-task.api.graphql` + `scheduled-task.resolver.ts`); there is no other
  management surface to add on top for a `ScheduledTask` — a bespoke mutation/panel duplicating
  any of these is scope creep, not a gap to fill: - `Query.scheduledTasks: [ScheduledTask!]!` — every registered task's `id`, `description`,
  `schedule`, `scheduleDescription`, `lastExecutedAt`, `nextExecutionAt`, `isRunning`,
  `lastResult`, `enabled`. Permission: `ReadSettings`/`ReadSystem`. - `Mutation.updateScheduledTask(input: { id, enabled }): ScheduledTask!` — enable/disable a
  task without a deploy. Permission: `UpdateSettings`/`UpdateSystem`. - `Mutation.runScheduledTask(id: String!): Success!` — trigger it right now, out of schedule
  (cooperative — sets a DB flag the strategy's own poll loop picks up, same
  `manualTriggerCheckInterval` mechanism regardless of which task). Permission:
  `UpdateSettings`/`UpdateSystem`. - There is **no** `deleteScheduledTask`/`removeScheduledTask` — a task's lifecycle is tied to
  the plugin code that registers it (remove the `ScheduledTask` from
  `config.schedulerOptions.tasks` to retire it, not an admin-API call).
  This is the actual "can we manage this job through Vendure's interface" answer — use it instead
  of building a bespoke panel/mutation for job control.

**What this does _not_ replace:** container/process-level control (restarting a hung or crashed
Node process, rolling out new code) is a completely different layer — `ScheduledTask` only
manages work _inside_ an already-running process. That's the separate, legitimate scope of
issue #81's Docker-based external process management.

**What `ScheduledTask` is _not_ for:** one-shot, on-demand work triggered by a user action or
event (generate this one report now, reindex after this one product change) — that's
`JobQueueService.add()`, Vendure's other, separate job mechanism (`activeQueues` process grouping
applies only to that one). Don't reach for `ScheduledTask` for a job that isn't inherently
periodic, and don't reach for a raw BullMQ `Queue`/`Worker` for either case — there is no
justification left in this codebase for hand-rolling either one.

**Audit checklist for any new or changed periodic work** — this list is mandatory and must be
gone through explicitly (not skimmed) in the issue's final audit pass (AGENTS.md's "Final audit —
separate session" step), for every `ScheduledTask` touched by the change, not just the newest one:

- [ ] Is it a `ScheduledTask` (not a raw `new Worker()`/`new Queue()`, not a bare
      `setInterval`/`setTimeout` loop)?
- [ ] Does its `schedule` come from `cronEveryMs(ms)` (`shared`), never a hand-rolled
      `` `*/${seconds} * * * * *` `` template — verify by actually restarting the app (a clean
      `make dev`) and confirming both `server` and `worker` finish bootstrapping (open their
      ports / respond to a health check), not just that the file compiles. A bad cron string
      here crash-loops the _entire_ scheduler for _every_ plugin, not just this one — a green
      `make test`/`make lint` does not catch it, since neither exercises
      `SchedulerService.onApplicationBootstrap` end-to-end.
- [ ] Does its `id` collide with an existing task anywhere else in the repo (`grep -rn "id: '"`
      across `**/*.scheduled-task.ts`)?
- [ ] Is it registered via `config.schedulerOptions.tasks` in the plugin's own `configuration`
      hook, not a bare `providers` entry with a manual `onModuleInit`?
- [ ] Does its `description` read like something an admin/staff user would understand from the
      `scheduledTasks` panel (no internal jargon)?
- [ ] Any instance/feature-flag gating (e.g. central-only, `kafkaEnabled`) checked inside
      `execute()` itself, not assumed from where the plugin happens to be registered?
- [ ] No leftover raw-BullMQ/Redis wiring (a `redis:` plugin option, an unused `RedisConfig`
      type) left behind after migrating a worker to `ScheduledTask`.
- [ ] **All three native admin-API job-control primitives verified working for this specific
      task, not merely assumed from the mechanism being generic** — actually query/call each one
      (via the admin GraphQL playground or an integration test) rather than trusting that
      registering a `ScheduledTask` is automatically enough:
    - [ ] `Query.scheduledTasks` returns this task's `id` with a correct `schedule`/
          `scheduleDescription` (confirms the cron string parses as intended — a malformed
          `*/N * * * * *` string fails silently into `getPattern()` returning falsy, logged only
          as a `Logger.warn` that's easy to miss, and the task never actually gets scheduled).
    - [ ] `Mutation.updateScheduledTask({ id, enabled: false })` then `scheduledTasks` shows
          `enabled: false` and the task stops firing; re-enabling brings it back.
    - [ ] `Mutation.runScheduledTask(id)` actually invokes `execute()` out of schedule (check
          `lastExecutedAt`/`lastResult` update, or the side effect it performs).
    - [ ] Required permission for each (`ReadSettings`/`ReadSystem` for the query,
          `UpdateSettings`/`UpdateSystem` for both mutations) matches which admin roles are
          actually expected to manage this task — not assumed to be SuperAdmin-only by default.

## Vendure-specific gotchas

- **GraphQL schema requires server restart.** Vendure builds the GraphQL schema once at startup. Any change to `customFields`, plugin schemas, or resolvers requires a server restart — hot reload does not apply.

- **A `fetch()` network failure is not the same as "logged out" — never conflate them.** Vendure's default `sessionDuration` is `'1y'`; a session cookie stays valid across ordinary server restarts (sessions are DB-backed, not held in memory). Real incident: both `useAuthStore`s (`packages/manager/src/stores/auth.ts`, `packages/storefront/src/stores/auth.ts`) had a bare `catch { customer.value = null }` around their "who am I" query — a transient network error (e.g. the dev server mid-restart) was indistinguishable from a real `activeCustomer: null` response, so a momentary blip force-logged-out an otherwise-still-valid session and bounced the user to `/login`. Fixed by having `adminApi`/`shopApi` (`packages/*/src/api/client.ts`) retry a few times with backoff on a genuine `fetch()`-level failure and throw a distinguishable `ApiNetworkError` only once retries are exhausted; the auth stores only clear their user state on a real, successful response confirming "not logged in" — an `ApiNetworkError` leaves the previous state alone. Apply the same pattern (retry + distinguish network failure from a real auth response) to any other code that decides "am I logged in" from an API call's success/failure.

- **Custom fields in Shop API filters are flat, not nested.** When filtering products by a custom field (e.g. `onSale`), it appears directly in `ProductFilterParameter`, not under `customFields`:

    ```graphql
    # CORRECT
    filter: { onSale: { eq: true } }

    # WRONG — customFields does not exist in ProductFilterParameter
    filter: { customFields: { onSale: { eq: true } } }
    ```

- **Custom fields are read-only to clients by default (#266):** `CustomFieldWritePolicyPlugin` forces `readonly: true` on every field not in `CLIENT_WRITABLE_CUSTOM_FIELDS` (`apps/server/src/custom-field-write-policy.plugin.ts`); a new field that a client must set goes into that allow-list with a reason. Never rely on `public` for write safety. See `docs/access-control.md`.

- **A `customField` written only by backend code (a sync worker, an ERP import handler, a one-time provisioning step) must be declared `readonly: true` — never leave it as a plain writable field "because nothing edits it yet."** Without `readonly`, Vendure's native Dashboard (and any other GraphQL client) renders a perfectly normal editable text box for it on the entity's detail page — nothing in the schema signals "this is system-owned," so a human can and eventually will hand-edit it, silently breaking whatever correlation/sync mechanism owns that field (a changed `erpId` breaks the anchor an entire creation flow depends on; a changed `sourceAdministratorId` breaks a branch replica's link to its Central source; a changed `departmentId`/`branchId` desyncs from the next ERP import, which will just overwrite it back anyway, hiding the tamper). Real incident: `access-control.plugin.ts`'s `Administrator.customFields` — `erpId`, `departmentId`, `branchId`, `position`, `sourceAdministratorId` were all plain writable fields; the native Dashboard's Administrator detail page showed all five as editable inputs, `erpId` included, defeating the entire point of anchoring Administrator creation on it (issue #119, Decision 5). **`readonly: true` only strips the field from the generated `Create<Entity>CustomFieldsInput`/`Update<Entity>CustomFieldsInput` GraphQL input types** (verified against `@vendure/core`'s `addGraphQLCustomFields`/`addActiveAdministratorCustomFields`) — it does **not** block a direct TypeScript call to `<Entity>Service.create()`/`.update()` from your own plugin code, since that bypasses the GraphQL input type entirely. So the fix is free: mark it `readonly`, and every legitimate backend writer keeps working unchanged — only a human clicking around the Dashboard/Admin UI loses the (wrong) ability to edit it. When adding any new `customField`, ask "does a human ever legitimately type a value into this field itself, or does something else derive/own it?" — if the latter, `readonly: true` from the start, not as an afterthought once someone notices the exposed control.

- **`GlobalFlag` is not exported from `@vendure/core`.** Use `'TRUE' as const` for `trackInventory` on variant create/update.

- **A raw-SQL condition referencing the `order` TypeORM alias inside a `Brackets` callback must quote the alias explicitly (`"order".column`, not `order.column`)** — `order` is a reserved SQL keyword. Outside `Brackets` (a plain `.where()`/`.andWhere()` string passed directly to the query builder), TypeORM's own `alias.property` auto-replacement recognizes and quotes it correctly; that replacement pass does **not** run inside a `Brackets` callback, so an unquoted `order.foo` there produces `syntax error at or near "order"` at query time — the query builds and compiles fine, and the bug is invisible until that exact code path actually executes (a latent bug can sit unexercised for a long time if the default/common case never hits it — real incident: `ErpOrderResolver.myOrders`'s erpStatus-filter and search branches, both inside `Brackets`, both had this; the default "all orders, no filter" view never triggered either branch, so it shipped and stayed broken until a filtered query was actually tested).

- **A plugin entity whose class name collides with a `@vendure/core` built-in entity name crashes bootstrap** with `error.entity-name-conflict` (e.g. `Refund` — Vendure core already registers its own `Refund`, tied 1:1 to a Vendure `Payment`) — regardless of which plugin/module the name comes from. Check for a collision before naming a new entity after a common domain noun; prefix with the plugin's own concept instead (e.g. `PaymentRefund` in `plugin-acquiring`).

- **A custom Query field for an existing entity's paginated list must use that entity's real, Vendure-generated `<EntityName>List!`/`<EntityName>ListOptions` — inventing a bespoke options/return type for it is not a legitimate escape hatch, it's fighting the framework.** `@vendure/core`'s schema post-processor (`generateListOptions`) auto-detects any Query field whose return type is an object type named `<EntityName>List` implementing `PaginatedList`, and _appends_ a second `options: <EntityName>ListOptions` arg — even if the field already declares its own differently-typed `options` arg. This isn't a bug to dodge: it's the actual mechanism implementing Vendure's documented paginated-list convention (docs.vendure.io/guides/how-to/paginated-list/) — the appended arg silently wins at runtime regardless of what you named your own, so a bespoke type just produces a broken field (GraphQL validation fails on every real client call — "used in position expecting type X" — while the SDL source looks completely correct) with no compile-time warning. Real incident: `myOrders(options: MyOrdersListOptions): OrderList!` in `plugin-erp-order` silently became `options: OrderListOptions` at runtime, breaking the storefront `/orders` page entirely. **The correct fix is to use the real `<EntityName>List!`/`<EntityName>ListOptions` as the field's actual type** — check first whether the custom filter you need already exists for free (`<EntityName>FilterParameter` auto-includes the entity's own customFields, flat — see the customFields-are-flat gotcha above); for a filter that isn't a plain column (e.g. free text spanning a joined table), add it as a separate sibling scalar arg alongside `options`, not folded into a custom `options` shape. Only reach for `ListQueryBuilder`'s `customPropertyMap` (maps a filter/sort key to an arbitrary joined-relation SQL expression) if the extra filter genuinely needs to compose with Vendure's own `filter`/`sort`/`_and`/`_or` machinery. Renaming the return type away from `<EntityName>List` to dodge the auto-injection (e.g. a hand-rolled `MyOrderList` wrapper) only makes sense if there's a real reason this query shouldn't participate in Vendure's list-query conventions at all — absent that, it's scope creep away from the framework's own tooling for no architectural benefit.

- **Collections in Shop API** have no `isTopLevel` filter — identify top-level collections by `breadcrumbs.length === 2`.

- **`MvCatalogDropdown` must be registered globally in `main.ts`** — it is used inside `AppHeader` which is outside Vue app scope for dynamic imports.

- **`[ID!]`/`ID!` GraphQL _input_ args are coerced to the entity id strategy's native type (a `number`, under this project's default auto-increment strategy) — but `id` fields on _output_ types are always serialized back to `string`.** Concretely: a mutation argument typed `counterpartyIds: [ID!]` arrives at the resolver as `number[]`, even though a `counterparties { items { id } }` query returns `id` as `string`. If an id from input args is persisted (e.g. into an `ApprovalRequest.payload` JSON blob) and later compared against an id from a query response (e.g. `Map.get(id)` keyed by query-returned ids), the comparison silently fails — a `number` and the `string` that looks identical are never `===`, and `JSON.stringify`/`Map` don't coerce. Real incident: `DiscountGrantService.requestGrant` stored `counterpartyIds` straight from `input.counterpartyIds` (typed `string[]` in TS, but actually `number[]` at runtime); `api/discounts.ts`'s `customerLabel()` then did `namesById.get(id)` against string-keyed data and always missed, silently falling back to printing the raw id instead of the customer's name. **Rule: any id captured from GraphQL input args and persisted or compared elsewhere must be explicitly `String()`-coerced at the point of capture** — don't trust the input type annotation, and don't assume it matches the shape of the same id coming back from a query.

- **Renaming/changing the bootstrap superadmin's identifier away from `SUPERADMIN_USERNAME` (without also updating that env var) makes Vendure silently recreate — or, worse, un-delete — a second superadmin on the next server restart.** `AdministratorService.ensureSuperAdminExists()` (`@vendure/core`) runs unconditionally on every app bootstrap: it looks up a `User` by `identifier === authOptions.superadminCredentials.identifier` (from `SUPERADMIN_USERNAME`/`SUPERADMIN_PASSWORD`, `apps/server/src/vendure-config.ts:71-73`) with **no `deletedAt` filter on that lookup** — if none is found (because the original account was renamed away from that identifier), it creates a brand new one with the env's default password; if one _is_ found but was soft-deleted, it silently sets `deletedAt = null` on both the `Administrator` and `User` rows, resurrecting it with its old password. Real incident (mivend#85's audit session, 2026-09-13): a superadmin renamed to `admin` on 2026-09-05 got a fresh, independent `superadmin`/`superadmin` account auto-created a week later on some later restart, because `.env.central.staging-integration`'s `SUPERADMIN_USERNAME` didn't get updated to `admin` until after that restart already happened — two real, both-working Administrator rows with the `SuperAdmin` role existed simultaneously, each with its own separate browser session (session cookies are scoped per frontend origin — `:8015` manager portal vs `:8016` native Dashboard — so each surfaced a _different_ logged-in identity with no visible contradiction until compared side by side). **Rule: the moment you rename/change the password of whichever Administrator is meant to be "the" superadmin for a contour, update that contour's `SUPERADMIN_USERNAME`/`SUPERADMIN_PASSWORD` in its `.env.*` file (and restart) to match exactly** — this env var isn't just a first-boot seed value, it's the identifier Vendure re-checks and self-heals against on _every_ restart, indefinitely. Cannot be fixed in mivend code (`@vendure/core`, "never modify Vendure core") — this is Vendure's own by-design lockout-prevention mechanism, not a bug to patch, only a footgun to know about. `apps/server/src/dashboard/default-superadmin-account/index.ts`'s alert (and the manager portal's matching `authStore.isDefaultSuperadminAccount` warning) only catches "I am currently logged in as the literal default `superadmin`/`superadmin`" — neither catches "a second, resurrected superadmin silently exists alongside the one I actually use."

- **Renaming an `@Entity()` class (or otherwise changing its implicit table name) under `synchronize: true` does NOT rename the table — it silently creates a brand-new, empty table under the new name and orphans the old one with all its data still in it, invisible to the app from that point on.** This project has no TypeORM migration files anywhere (`synchronize: true` for every non-production `NODE_ENV`, `apps/server/src/vendure-config.ts`) — a class rename is the _only_ way an entity's table changes shape here, and `synchronize` only ever creates/alters tables for currently-known entities; it never drops or renames a table that no longer has a matching entity. Real incident (issue #119/#104 follow-up, 2026-09-20): `PendingErpUser` → `ErpUser` renamed the entity class with no explicit `@Entity('pending_erp_user')` pin and no data-migration step; on staging-integration this **orphaned 1218 real, already-synced ERP candidate rows** in the now-invisible `pending_erp_user` table — the new `erp_user` table synchronized in empty, so every "Pending ERP users" list (Dashboard and manager portal both) correctly, faithfully reported zero rows, which looked exactly like "the data was deleted" to everyone watching, including the user testing live. Nothing was actually deleted; both tables coexisted in Postgres the whole time (confirmable via `\dt` in the running container) until someone manually re-`INSERT ... SELECT`-migrated the old table's rows into the new one's schema. **Rule: before renaming any `@Entity()` class, decide explicitly — either (a) pin the old table name via `@Entity('old_table_name')` so `synchronize` keeps writing to the same table (no data movement needed, only worth it if the column shape didn't also change), or (b) if the table name is meant to change for real, write and run a real migration (or at minimum a one-off `INSERT INTO new_table SELECT ... FROM old_table` before merging) that copies every row across, then drop the old table only after confirming the copy — never let `synchronize` "handle" a rename by itself.** This applies with extra weight to any table `erp-integration`'s inbox-driven handlers or a Kafka consumer write to on a contour connected to a real external broker (`staging-integration` per `docs/environments.md`) — an inbox message already marked `processed` will never be redelivered, so a rename-induced silent orphan on that contour is not just invisible until discovered, it's **unrecoverable via reprocessing** (the only recovery path left is exactly this kind of manual, after-the-fact data-copy triage). A quick way to sanity-check after any entity rename that has landed on a contour with real data: `docker exec <postgres-container> psql -U postgres -d <db_name> -c "\dt"` and look for _both_ the old and new table names still present — if the old one still exists and has rows, migrate them before calling the rename done.

- **A raw `UPDATE`/`DELETE ... RETURNING` run through the TypeORM `query()` (`ctxQuery`) returns `[rows, count]`, not the rows.** Code that loops over the result treats the count as a row, and a field read from it is `undefined` (one sender wrote `NaN` into an integer column every tick). **Rule: wrap it in a CTE and read it back with a `SELECT`** (`WITH r AS (UPDATE ... RETURNING ...) SELECT * FROM r`); a sender or worker that claims rows has a real-Postgres test that runs it over a due row.

---

## Dev seed rules

All test/dev data is inserted exclusively via `make seed`, which calls `infrastructure/scripts/seed-erp.mjs`.

The seed script sends data **only through the `erp-import` plugin REST endpoint** (`POST /erp/import/batch`). This means every data type that needs to be seeded must have a corresponding record type in the plugin (`product`, `price`, `stock`, `customer`, etc.).

**Never seed via:**

- Admin GraphQL API directly
- Raw SQL / `psql` exec
- TypeORM repositories called outside the plugin
- Any other bypass of `erp-import`

The only exception: data that structurally cannot be expressed as an import record (e.g. Vendure system configuration, channel setup, tax zones). In that case, document the reason inline in the seed script with a comment explaining why the plugin cannot handle it. Existing exceptions: RBAC roles/scope config (create-only at server boot, never overwritten: edits made in the admin UI survive; created by `RoleProvisioningService` from `packages/plugins/access-control/src/default-roles.ts` — issue #134, no longer a manual seed script), `seed-erp.mjs`'s `ensureOrgStructureAdmins` (demo Administrator logins), `seed-approvals.mjs` (`ApprovalRequest` rows — a real workflow state machine, not ERP master data; goes through the real Admin GraphQL mutations, same as a manager would use).

If a new data type needs seeding — **add a record type to `erp-import` first**, then use it from the seed script.

Use **`make seed-all`** to run the full local seeding order in one command: `seed` → `seed-approvals` (also what `dev-fresh.sh` runs) — manager-portal roles are no longer part of this order, they self-provision at server boot. The targets stay separate (and order-dependent — `seed-approvals` needs administrators/counterparty `cnt-001` already existing) only for the occasional case of re-running just one without wiping the others.

A trading point written outside the ERP stream (staff edit, customer add, `upsertTradingPoint`) must carry a valid location (`resolveTradingPointLocation`); ERP points without one are reported by the drift check (`tradingPointsWithoutLocation`).

---

- Never import `pg`/`pg-pool` in plugin source (lint-enforced): use the TypeORM/Vendure connection so the UTC parser and session zone from `apps/server/src/pg-utc.ts` apply; the only exception is notification's LISTEN/NOTIFY clients.

## Concurrency

Full rules: `docs/concurrency.md`. Hard rules for any read-compute-write of shared rows:

1. Take a lock inside a transaction and read AFTER it (`withAggregateLock` from `shared`, or `FOR UPDATE`).
2. Prefer atomic SQL or recompute-from-source over patching a value from a snapshot.
3. EventBus subscribers never write from `event.order`; re-read inside the lock.
4. Never swallow errors in handlers; log at error level (`subscribeAndLog`), or mark `// best-effort: <reason>`.
5. No raw `pg_advisory_xact_lock`; no SERIALIZABLE by default; fixed lock ordering.
6. A real-Postgres concurrent-writer test is mandatory; run the `concurrency-audit` skill on such changes.
7. Every DB call goes through the ctx: `getRepository(ctx, ...)`, `ctxQuery(connection, ctx, sql, params)` from `shared`; no `rawConnection`/`DataSource` (lint `db/no-raw-connection`, `docs/concurrency.md` "Connections").
8. Background work picked up by several workers that outlasts a short transaction: lease-based claim, `docs/concurrency.md` (i); never hold a transaction or lock across the work.

---

## Testing

Run the `test-design` skill before writing or changing any test here, per AGENTS.md's Testing
requirements. Tests run against the local contour's seeded data only — see
`docs/environments.md`'s "Testing must stay within the local contour". If a scenario needs seed
data that doesn't exist yet, extend `erp-import`'s seed data (see "Dev seed rules" above) or the
test's own fixtures.
