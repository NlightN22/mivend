# GraphQL codegen and schema snapshots

The manager portal (Admin API) and the storefront (Shop API) generate their typed documents from a committed,
sorted SDL snapshot, not from a running server:

- `packages/manager/schema/admin-api.graphql`
- `packages/storefront/schema/shop-api.graphql`

`pnpm --filter @mivend/manager codegen` and `pnpm --filter @mivend/storefront codegen` read the snapshot and the
`src/**/*.graphql` documents; no server is needed.

## Refreshing the snapshot

Any change to a server GraphQL schema (plugin `schema.ts`, custom field, permission-gated field) needs
`make schema-snapshot` and the two changed `.graphql` snapshot files in the same commit.

`make schema-snapshot` boots a throwaway server and database through the access-test harness
(`apps/server/src/__tests__/access/harness/schema-snapshot.ts`), introspects both APIs and prints them with
`lexicographicSortSchema`. It needs the dev infrastructure (`make up`) like `make test-access`.

## Canonical environment

The harness environment (`server-env.ts`, shared with `make test-access`) plus the four `OIDC_*` placeholders,
because the OIDC sign-in schema exists only when they are set. A schema extension that depends on another
environment switch must be switched on in `OPTIONAL_SCHEMA_ENV` in the snapshot script, so the snapshot holds every
field any contour can expose.

## Check

CI (`integration.yml`) runs the snapshot script and fails on a diff, so a schema change without a snapshot update
cannot merge. `apps/server/src/__tests__/unit/list-schema-parity.test.ts` reads the manager snapshot.
