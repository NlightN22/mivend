# Named product scopes (P3.6, slices 1 and 2)

A named, versioned directory of product selections shared by territories and plans (ADR-003: "product_scope,
product_scope_version"). Slice 1 is the directory; slice 2 lets territory product rules pin a published version (see "Adoption").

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

A version is never deleted, cascaded or removed (pins and frozen plans resolve it); `product-scope-version-guard.test.ts` holds this.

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

`ReadTerritories` and `EditTerritories`, with no hierarchy binding, gate the whole directory. The rules below are built for
territory rules (slice 2) and are the contract for plan lines:

- A published scope is edited only by a new version; a published version is never changed.
- A published version pinned by a rule keeps resolving through its pinned version, also after a newer one is published.
- A new version affects a consumer only when that consumer moves its pin.
- Retiring a scope that an open rule references is refused (`PRODUCT_SCOPE_IN_USE`, `count` in the error extensions). Closed
  rules (history) do not block it.

## Adoption

Built (territory product rules, slice 2):

- `territory_product_rule` has `productScopeUuid` and `scopeVersion` (both set or both empty, a CHECK). A pinned rule keeps
  `filter = {}` and `exclude = false`; its own conditions must be empty (`PRODUCT_RULE_SCOPE_CONFLICT`, the same for a pin
  with `exclude`). Slice rules and control rules refuse a pin.
- A new pin names a published version of an active scope (`PRODUCT_SCOPE_NOT_FOUND`, `_RETIRED`,
  `PRODUCT_SCOPE_VERSION_NOT_PUBLISHED` for a draft, a retired or an unknown version). An unchanged pin is kept as is even
  after its version was superseded.
- Moving a pin is the existing `setTerritoryProductRules`: the same list with another `scopeVersion` closes the old row and
  opens a new one (journaled like any rule edit). There is no separate move mutation.
- One seam: `ProductRuleRowsService.expand` replaces a pinned rule by the rows of its pinned version (`resolveVersion`, never
  a draft), dated by the rule's own period. The preview, the set, the transfer plan and the violation drift read through it;
  `effectiveRangeCte` throws on an unexpanded pinned row, so a missed path fails and never matches every product.
- Concurrency: a new pin takes the scope lock `product-scope:<uuid>` after the channel lock; `retire` counts open rules
  under the same lock. A concurrent retire and pin leave one winner (int test).
- Frozen plans: freezing a territory plan copies a pinned rule into `sales_plan_version_rule` as the rows of its pinned
  version (resolved in SQL at freeze time), so a frozen plan never changes with later scope versions, a moved pin or a retire.

Remaining:

1. Plan lines pin a scope the same way (`productScopeUuid` + `scopeVersion` on the line, rows from `resolveVersion`).
2. Territory model version and simulation (T23) read the same resolved rows.
3. UI: directory list, draft editor, publish, the pin picker on a rule (gap rows T22, T23).
