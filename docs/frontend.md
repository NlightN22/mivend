# Frontend architecture

Storefront for B2B clients. Located at `packages/storefront/`.

## Stack

| Layer      | Library                                   | Notes                                               |
| ---------- | ----------------------------------------- | --------------------------------------------------- |
| Framework  | Vue 3 (Composition API, `<script setup>`) |                                                     |
| Build      | Vite 6                                    |                                                     |
| UI         | Element Plus                              | Virtual-scroll tables (`ElTableV2`), B2B components |
| State      | Pinia                                     | One store per domain                                |
| Routing    | vue-router 4                              | History mode, auth guard                            |
| GraphQL    | graphql-codegen                           | Types generated from the committed Shop API snapshot       |
| i18n       | vue-i18n 9                                | Russian only for now; structured for expansion      |
| Type check | vue-tsc                                   |                                                     |

## Folder structure

```
packages/storefront/
├── src/
│   ├── api/
│   │   ├── client.ts             # Base fetch wrapper (auth, error handling)
│   │   ├── codegen.ts            # graphql-codegen configuration
│   │   └── generated/            # Auto-generated types — do not edit manually
│   │
│   ├── components/               # Reusable components, grouped by domain
│   │   ├── catalog/              # ProductCard, OemSearchInput, PriceTag, ...
│   │   ├── order/                # OrderTable, OrderStatusTag, ...
│   │   └── ui/                   # Thin wrappers over Element Plus if needed
│   │
│   ├── composables/              # Shared logic extracted from components
│   │   # useInfiniteList, useOemSearch, useDebounce, ...
│   │
│   ├── i18n/
│   │   └── ru.ts                 # All UI strings in Russian
│   │
│   ├── layouts/
│   │   ├── DefaultLayout.vue     # Header + sidebar + router-view
│   │   └── AuthLayout.vue        # Centered layout for login/error pages
│   │
│   ├── pages/                    # One file per route, thin — delegates to components
│   │   ├── auth/
│   │   │   └── LoginPage.vue
│   │   ├── catalog/
│   │   │   ├── CatalogPage.vue   # Search + infinite product list
│   │   │   └── ProductPage.vue   # Product detail + add to cart
│   │   ├── cart/
│   │   │   └── CartPage.vue
│   │   ├── orders/
│   │   │   └── OrdersPage.vue    # Order history with virtual-scroll table
│   │   └── account/
│   │       └── AccountPage.vue   # Credit limit, price type, trade points
│   │
│   ├── router/
│   │   └── index.ts              # Routes + auth guard
│   │
│   ├── stores/                   # Pinia stores, one per domain
│   │   ├── auth.ts
│   │   ├── cart.ts
│   │   └── catalog.ts
│   │
│   ├── App.vue
│   └── main.ts
│
├── codegen.ts                    # graphql-codegen config (root level)
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Key rules

- **Pages are thin.** No business logic in page components — delegate to composables and stores.
- **Never edit `src/api/generated/`** — it is not committed; `dev`, `build`, `test`, `type-check` and `pnpm lint` regenerate it.
- **All GraphQL operations are typed.** Raw string queries with manual types are forbidden.
  Run `pnpm --filter @mivend/storefront codegen` after changing `.graphql` operation files; after a server schema change run `make schema-snapshot` (docs/codegen.md).
- **One Pinia store per domain.** Stores do not import each other — use composables for
  cross-domain logic.
- **i18n from the start.** No hardcoded Russian strings in templates — use `$t('key')`.
- **Virtual scroll for long lists.** Use `ElTableV2` for order history and product lists
  that may exceed 100 rows. Standard `ElTable` only for short static lists.

## GraphQL operations

Operation files live next to the component that uses them:

```
src/pages/catalog/catalog.operations.graphql
src/pages/orders/orders.operations.graphql
```

Codegen picks them up via glob and generates typed composables into `src/api/generated/`.

## Field standards (#352)

One behaviour per field type in both portals; never a bare `MvInput` for these:

| Field | Component | Rule (`ui-kit/src/utils/fieldValidation.ts`) |
| --- | --- | --- |
| Person name | `MvNameInput` | letters only, capitalised, two words |
| Phone | `MvPhoneInput` | masked, full number |
| Address | `MvAddressInput` (fetcher injected) | 10+ characters with a digit |
| Location | `MvLocationPicker` | required |
| E-mail | `MvEmailInput` | no spaces, `a@b.c` shape |
| Working hours | `MvWorkingHoursInput` | plain text in any language, optional preset suggestions (the portal passes localized ones), 200 characters max |

Forms show an error only after the field was touched (blur) or a submit was tried, and an ERP value that
was not edited is not re-validated. Each portal maps the shared error keys to its own messages
(both portals: i18n keys, ru and en). The manager fetches suggestions through the admin
`suggestAddress` query.

## Filter picker

Select-like and entity-like filter columns use one multi-value picker (`MvFilterPicker`, in the builder's filter editor)
with the operators "is one of" / "is not one of"; `eq`/`notEq` stay for string, number and id columns. The
per-list conversion status is tracked in `docs/list-filters-inventory.md`.

- Column declaration: `type: 'select'` with `options` (local list, filtered on the client) or `type: 'reference'`
  with `suggest` (server lookup, `referenceColumn({ contains: false, ... })` for the picker only). `FilterOption.hint`
  is a muted second element of the row (a count); it never reaches a filter chip.
- Both sources show the first 10 on open (empty query) and search while typing (lookups are debounced, a newer
  query aborts the stale request). A full page shows a "keep typing" note. Local matching is
  `normalizeForMatch` in `filterOptionsByQuery.ts` (lowercase, yo to ye): the one hook for the shared matcher.
- `nullable: true` adds a pickable "Not specified" value (`NOT_SPECIFIED_VALUE`) that combines with the other picks.
  Its mapping to the server filter is `listOperators` in `filterToVendure.ts`; adapters with their own mapping
  (analytics) convert the value themselves.
- A select column whose options load later (settlements type/organization, discounts price type/group) is declared
  `select` with empty `options` and filled by the table, so URL and saved-view restore accept `in`/`notIn` at once.
  Quick pickers outside the builder (bulk activation Branch/Manager) use `MvFilterPicker` and edit the builder's own
  `in` condition.
- `filterNullableLabelKey` (column) / `FilterColumn.nullableLabelKey` is a UI label key that replaces "Not specified"
  in the picker row and the chip where the null member means something else: orders placed by the customer, a
  discount for all customers. It is a key of the `ui` messages, so it follows the language switch.
- Server contract for bespoke (non-engine) lists: `<field>s` / `exclude<Field>s` list arguments, the empty string is
  the "Not specified" member; `applyMemberFilter` in `packages/shared/src/member-filter.ts` binds them for TypeORM
  query builders. View chips (tab-like) keep their own pinned argument and are not filters.
- Keyboard: arrows move, Enter picks, Escape closes. A select column that still declares `operators: ['eq', ...]`
  keeps the single select until its list is converted.

### Standard entity filters

An entity that appears as a column in any list (customer, trading point, order manager, customer manager, organization,
product, manufacturer, warehouse, branch, department, order status) carries the same filter contract in every table:
"is one of", "is not one of", "Not specified", and "in group" / "not in group" where the entity has a group. The
contract is the standard, not the data source: each list supplies its own suggest lookup, and the service behind a
list (the shared list filter engine, or any future one) must accept all of these operators. Build the column through the
entity registry, never by hand; a hand-made filter for a registered entity is a defect. A list that cannot take an
operator of its entity is not done.

Not every entity column is plain: a column whose value the response hides from some callers (the sales plan manager,
shown only to readers of the whole plan) is visibility-gated. Its server filter matches the value only on rows the
caller may see it on (other rows read as "Not specified"), never the stored value, or the filter becomes an oracle.

## Home widgets

"New arrivals", "On sale" and "Popular" take ids from `newArrivalProductIds`, `saleProductIds` and `popularProductIds`
(`popular-products` plugin). A product is offered only when it is enabled, in the channel, in stock at the viewer's
branch warehouses, has a variant with an organization (as in the catalog) and is not in a hidden category
(matched by category slug, as the whole shop hides it). The scroll row repeats its list for the endless wrap only when
there are more cards than fit, so short rows show each product once.

## Catalog filters

- One filter sidebar for both portals: `MvCatalogFacets` in ui-kit, with one `MvFacetGroup` per facet
  (checkbox rows with an optional icon, first 7 rows, "Show all" expands to a searchable list). Never
  build a portal-local filter block; add the variant to ui-kit.
- Manufacturer is a `manufacturer` Facet whose FacetValue `code` is the ERP manufacturer id
  (`ManufacturerFacetService`). With `SEARCH_BACKEND=external` its counts come from search-service and
  clicks are mapped back to ERP ids in the search plugin. The icon is optional (`iconUrl`); without one a
  letter avatar is shown.
- Code matches (#307): a query containing an article, part number or manufacturer code returns `SearchResponse.skuMatches / partNumberMatches / manufacturerCodeMatches` (`{ items, total }`, null when empty, disjoint, priority sku > part number > manufacturer code, full-text `items` exclude them). The first page asks each group for up to 24 hits (a bigger group is a too-broad query and the storefront shows a refine note), later pages and facets-only requests ask for 0 items but exact totals; the storefront lists the groups first with a badge, suggestions and the manager portal put them ahead of full-text hits. Both backends serve them: external through search-service, internal through Elasticsearch (`internal-code-matches.*`, `code-match-query.ts`): the index holds separator-stripped lower-case product-level keyword fields (`product-skusNormalized`, `product-partNumberNormalized`, `product-oemCodesNormalized`), exact and prefix hits match on them, each group runs the same filters as the full-text search and excludes the higher-priority kinds. The internal side fills `matchReasons` for article matches only. Existing contours need a full reindex (admin `reindex`) after upgrading, otherwise the new fields are empty. The manager catalog shows the code groups on top of its first page and its counter/pager counts full-text hits only, so a later page never ends up empty. A very short code such as `10` is a prefix query like on search-service, so it can fill the article group up to the 100 cap ahead of full-text hits (same behaviour on both backends, no minimum length). Facet values and collections span the three code groups plus the full-text hits (internal: the `facetUnion` query mode, no code exclusion), so the filter panel and category counts stay populated for an article query.
- Category navigation is `MvCategoryNav` + `collectionSlug`, not a facet (the `category` facet is hidden).
- Sort and price filter use Vendure's `SearchInput.sort {name, price}` and `priceRangeWithTax` (minor
  units) on both backends. The shop query `searchCapabilities { sortKeys priceRange }` says what the
  active backend honours; the storefront shows only those sort options and hides the price block
  otherwise. External: price range and price sort send `priceTypeId` (the viewer's effective `PriceType.externalId`:
  main-contract/assigned type, else the branch default; omitted when it has no externalId, then
  search-service uses its fixed indexed type), so the order follows the displayed tier.
  Internal (Elasticsearch): name sort only; its index holds Vendure's own imported list price, not the customer's price-entry price, so price sort/range would mislead. The catalog shows all products (`availableOnly` is always sent explicitly, search-service defaults it
  to true; `availabilityMode: onHandAndErp` is always sent too, but it only affects the filter and totals when `availableOnly` is true (the provider's `hasAvailableOffer` fields always follow the `status` rule): offer active AND quantity > 0 AND ERP availability missing or > 0, i.e. the "One availability formula" in order-flow.md without allocations, which search cannot know. The internal Elasticsearch backend ignores the mode: it has no ERP availability, so its in-stock filter stays on-hand only, a pinned no-op, real implementation tracked in #177); the in-stock toggle narrows to the viewer's branch. Manager catalog hides the price
  block (its price/in-stock filters are inert). `inStock` IS applied: it narrows search-service to the viewer's branch warehouses
  (`filters.warehouseIds`), and the list shows `SearchResult.stockLevel` (see docs/order-flow.md).
- A request with no query, category or filter (home page, catalog root) is answered from mivend's own
  DB, not search-service: one paginated id query, no facets, ordered by id (so newest-imported products
  do not come first) or by name. search-service
  rejects such a request and has nothing to rank (price sort and a price range are the exceptions, they go
  to search-service). The in-stock filter on the bare catalog is applied in
  that same query (SQL in plugin-reservation's `in-stock-filter.ts`, kept in sync with
  `ReservationAvailabilityService`): only products with an enabled variant whose branch ATP is above 0 in the viewer's warehouses; a viewer with no warehouses gets nothing.
  A branch with no resolvable stock locations likewise gets an empty in-stock list (no fallback to the default stock location, unlike `getAvailableToPromiseBatch`).
- Mobile: no filter sidebar is shown on phones, only search. This is deliberate; do not revisit per page.

## Page priority

1. Login + auth guard
2. Catalog with OEM search
3. Product detail
4. Account (credit limit, price type)
5. Orders history
6. Cart + checkout

## Brand

Brand shown anywhere in the storefront comes from the Shop API `manufacturer { name }` field on
`Product`/`SearchResult` via `brandOf` — not from a `brand` facet (none exists). See
`docs/pricing.md` "Brand / manufacturer".

## Storefront document pages

The account menu group "Documents" has exactly one page per document kind: proforma invoices
(`/proforma-invoices`), contracts (`/contracts`), returns (`/returns`) and reconciliation acts
(`/reconciliation-acts`); `DOCUMENT_LINKS` in `composables/accountMenuItems.ts` is the single list
behind the sidebar, the account dropdown and the mobile More sheet. Documents of any other type have
no storefront page by design. The old `/documents` route only redirects to `/returns`, and the
dashboard documents blocks show returns only.

## Analytics report links

The order and sales reports (`/analytics/orders`, `/analytics/sales`) keep their filters in the URL query, which wins
over defaults on load: `from`, `to` (ISO dates), `granularity`, `dimension`, `mainManager=1`, and `conditions`
(the filter builder text, `column:operator:value;...`). Link shortcuts: `customers`, `brands`, `products`, each a
repeated param (`?customers=A&customers=B`) with ordinary single URL encoding; one value is one name, so commas and
`%` stay inside it. A shortcut joins the same column's "is one of" condition from `conditions` (names merged, no
repeats), or creates it. The values are the NAMES the pickers use (the server resolves a name inside the viewer's
scope), not ERP ids; `brands` and `products` exist on the order report only. Shortcuts are rewritten into `conditions`
on the first filter change, single or repeated, and no shortcut stays in the URL.
