---
name: storefront-rules
description: Rules specific to packages/storefront (the customer-facing client portal) — thin pages, codegen-only GraphQL, i18n, virtual scroll, one Pinia store per domain. Read alongside the frontend-rules skill (common ui-kit rules) whenever working in packages/storefront.
---

# Storefront rules

Read the **`frontend-rules`** skill first (common ui-kit conventions shared with `packages/manager`)
— this skill covers what's specific to the customer-facing storefront. Full architecture:
`docs/frontend.md`.

1. **Pages are thin.** No business logic in `pages/` — all logic goes to composables or stores.
   A page component should only compose: layout + components + store calls.

2. **Never edit `src/api/generated/`** — it is not committed; dev, build, test and lint regenerate it from the committed schema snapshot.
   Run `pnpm --filter @mivend/storefront codegen` after changing `.graphql` operation files, and `make schema-snapshot` after a server schema change (docs/codegen.md).

3. **All GraphQL operations must be typed via codegen.** Raw string queries with hand-written
   types are forbidden. Every query/mutation lives in a `.graphql` file next to the page or
   component that uses it.

4. **No hardcoded UI strings in templates.** Use `$t('key')` from vue-i18n.
   Strings live in per-domain catalogues `src/i18n/en/*.ts` (source of key types) and
   `src/i18n/ru/*.ts`; dates/numbers/money go through `src/i18n/format.ts`, never a hardcoded locale.

5. **Virtual scroll for long lists.** Use `ElTableV2` for any list that may exceed 100 rows.
   Standard `ElTable` only for short static lists (e.g. cart items).

6. **One Pinia store per domain.** Stores do not import each other.
   Cross-domain logic belongs in a composable, not in a store.
