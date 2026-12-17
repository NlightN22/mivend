# Named product scopes (P3.6, slice 1)

A named, versioned directory of product selections shared by territories and plans (ADR-003: "product_scope,
product_scope_version"). Slice 1 is the backend directory only; nothing consumes it yet.

## Model

- `product_scope`: `uuid`, numeric `number` (sequence `mivend_number_seq_product_scope`, `NumberingService`), `name`,
  `status` (`active` or `retired`), `createdByUserId`.
- `product_scope_version`: `scopeId`, `version`, `state` (`draft`, `published`, `retired`), `validFrom` (the publication
  day, UTC), `validTo` (exclusive, the day the next version or the retirement took over), `rules` (jsonb), `note`,
  publisher and retirer. Partial unique indexes allow one draft and one published version per scope.
- A rule is `{ exclude, kind, filter }`. `kind` is `brand` (manufacturer ids), `category` (collection ids) or `sku`
  (product ids). The `filter` is the territory product rule filter (`ProductRuleFilter`) with that one key, so the shared
  `packages/shared/src/product-selection` validation (`normalizeRules`, limits) and evaluation (`effectiveRangeCte`,
  `filterConditionSql`) apply unchanged. There is no second matcher. Ids are not checked for existence, like territory rules.
- A scope needs at least one include row to be saved or published.

## Lifecycle

- `createProductScope(name)` makes the scope and an empty draft version 1.
- `saveProductScopeDraft(scopeUuid, rules, note)` replaces the rows of the open draft. With no draft it opens version n+1;
  without `rules` that draft is cloned from the latest published (or retired) version. With `rules` they are the new rows.
- `publishProductScopeVersion(scopeUuid, version)` needs the open draft with that version number (otherwise
  `PRODUCT_SCOPE_VERSION_STALE`). It retires the published version (`validTo` = today) and publishes the draft
  (`validFrom` = today).
- A published or retired version is never edited. `retireProductScope` retires the published version and the scope; a retired
  scope refuses saves and publishes but still resolves for the days it was published.
- Every write runs under the advisory lock `product-scope:<uuid>` (`docs/concurrency.md`); the partial unique indexes are the
  last guard. A concurrent publish test shows one winner and one published row.

## Resolve

`ProductScopeReadService.resolve(ctx, scopeUuid, atDate)` returns the version whose period holds the day (drafts never
apply) as `ProductRuleRow`-shaped rows dated by the version period, plus the `kind`. A consumer passes these rows to
`effectiveRangeCte` and the compiler. Unknown or malformed uuid and a day outside every period give `null`.

## API and rights

Admin API: `productScopes(options)` (shared list filter engine: number, name, status, createdAt; search by name or number),
`productScope(uuid)` with all versions, and the four mutations above. Reads need `ReadTerritories`, writes `EditTerritories`;
no new right. The directory is shared and has no owner or department scope, so the right is the whole gate. Both entities
are journaled. Refusals carry the codes `PRODUCT_SCOPE_NOT_FOUND`, `_RETIRED`, `_NO_DRAFT`, `_VERSION_STALE`, `_RULE_INVALID`
(texts in `territories.errors`, ru and en).

## Who may edit a scope that other territories or plans reference

Today `ReadTerritories` and `EditTerritories`, with no hierarchy binding, gate the whole directory. Once territory rules and
plan lines adopt a scope (next slice) the rule is fixed now as a design note, built in the adoption slice:

- A published scope is edited only by a new version; a published version is never changed.
- A published version already pinned by territory rules or plans keeps resolving through its pinned version.
- A new version affects a consumer only when that consumer moves its pin.
- Retiring a scope that is referenced is refused.

## Adoption plan (not in this slice)

1. Territory product rules and plan lines get an optional `productScopeUuid` + pinned `version`; the rows come from `resolve`.
2. Territory model version and simulation (T23) read the same resolved rows.
3. UI: directory list, draft editor and publish (gap rows T22, T23).
