---
name: manager-table-standard
description: Mandatory before adding a new manager-portal list/table, adding or changing a column on an existing one, or touching any Customer*Tab.vue / Customer*DataTable.vue / *Page.vue+*DataTable.vue pair. Checks the table against the project's standard shape (identifying column, search, filters, mobile hints, pagination) so this isn't re-litigated per table.
---

# Manager portal table standard

**No nested scrollbars:** the page is the only vertical scroll; a table never gets its own vertical scrollbar (no scroll height or max-height on the grid), horizontal scroll only when columns do not fit. See `docs/ui-standards.md`.

## Start here

Every table in the manager portal is the standard list, no exceptions: the shared filter engine on the
server (whitelisted fields, bound parameters, no regex), the toolbar Filter builder, saved views
(`TableViewsMenu`), URL sync, counted chips, mobile cards, and a search box on the identifying column. A table
inside a wizard, picker or tab is the same table with a preset or an extra column (selection column, readiness
chips, a fixed customer), never a bespoke filter UI with its own funnels, selects or state.

Copy, do not reinvent: `components/orders/OrdersListTable.vue` + `composables/useOrdersList.ts` +
`api/orders-filter.ts` (full list), `components/bulk-operations/BulkHistoryTable.vue` +
`composables/useBulkHistory.ts` (small list), `components/bulk-operations/CounterpartyActivationDataTable.vue` +
`composables/useActivationCandidates.ts` (selection wizard step), and `counterparty-filter-engine.ts` for a custom
server query.

Before declaring done, check each line: filter builder (`filterType` columns, no `filterConfig` funnels) / Views
control with its own `viewsKey` / URL holds search, chip, filters, sort and page size / chips with counts from one
`take: 0` request / mobile hints on every column / the server applies the filter on top of the visibility scope
with a real-Postgres test incl. hostile input / a screenshot of desktop and phone next to the reference list.


This is the single canonical checklist for what a "done" manager-portal list/table looks like in
this project. Reference implementations: `OrdersList.vue` + `OrdersListTable.vue`
(packages/manager/src/components/orders/) — the fullest-featured example — and
`ProformaInvoicesList.vue` + `ProformaInvoicesListTable.vue` for a simpler shape. A customer card tab
is that same list with a fixed counterparty and its own `urlPrefix`, never a copy. Read one of these before implementing a new table if you haven't already.

Apply this checklist any time you: add a brand-new table, add/change a column on an existing
`MvAdvancedDataTable`-based table, or migrate an older `MvTable`-based table to
`MvAdvancedDataTable`. It applies regardless of whether the table lives under a customer-detail
tab or a top-level `*Page.vue`.

## The standard shape

1. **One identifying/required column with a real toolbar search box bound to it.**
   Every table has exactly one column that's the table's own natural identifier (an order #,
   proforma invoice #, payment #, discount #, proforma invoice number — whatever a human would actually search for
   first). That column:
    - is declared `required: true` in its `AdvancedDataTableColumn` (never hideable via the column
      toggle),
    - has a real `filterConfig` (usually `{ type: 'text', placeholder: '... contains…' }`),
    - is wired as the table's `:search="{ filterKey: '<field>', placeholder: 'Search …' }"` prop on
      `MvAdvancedDataTable`, giving a toolbar search box in addition to the column's own funnel
      filter (see `ProformaInvoicesListTable.vue`'s `number` column for the minimal example, or
      `OrdersListTable.vue`'s `code` column).

2. **Base column order: identifying number first, creation date second**, before any other
   column. If the entity has no exposed creation date yet, add one (`createdAt: DateTime!` on the
   GraphQL type — every entity extending `VendureEntity` already has the DB column, so this is
   usually a schema-only change, see `ProformaInvoice.createdAt`/`PaymentAttempt.createdAt` in
   `plugin-acquiring`'s `admin.schema.ts`; a hand-assembled return object like
   `DiscountGrantForCustomer` needs the field copied across explicitly too, see
   `discount-grant.service.ts`'s `findForCounterparty`). Every other column comes after these two,
   in whatever order makes sense for that table. `mobile: { primary: true }` still goes on the
   number column only (point 5 below) — the date column has no special mobile hint by default.

2b. **Filter typing follows the column's value set.** A bounded value set (types, statuses, organizations,
   channels, branches, price types) is a `filterType: 'select'` (operators `eq`/`notEq`) with `filterOptions` loaded
   from data, never hardcoded; only unbounded columns (customer, number, free text) use text operators. Check every
   column of a new list against this.

2a. **Every list filters through the shared Filter builder, never per-column header funnels.**
   The search box (point 1) is the main text filter; every other filterable column declares
   `filterType` (and `filterOptions` for selects; `filterField`, `filterScale`, `filterOperators` when the
   server field, unit or operator set differs) on its `AdvancedDataTableColumn`, with `filterConfig:
   { type: 'none' }`. The table holds the conditions as `v-model:conditions`; the list query uses
   `toVendureFilter(conditions, toFilterColumns(columns))`, the URL uses `conditionsToQuery`/
   `conditionsFromQuery`, and saved views store the same list (`TableViewFilters`). Operators per type are
   fixed in ui-kit (`docs/ui-standards.md`, "Filter builder"); never build a second filter mechanism. A
   list still on header funnels is migrated when it is next touched. Reference: the orders list
   (`ordersColumns.ts`, `api/orders-filter.ts`).
   **Entity columns** (customer, trading point, order manager, customer manager, organization, product,
   manufacturer, warehouse, branch, department, order status; registry `api/entityFilterRegistry.ts`): the
   filter is built only by spreading `...entityFilter(entity, { lookup | options, serverField?, nullableLabelKey? })`
   (`entityColumn` for builder columns outside a table). A hand-made filter for a registered entity is a
   defect (`entityFilters.test.ts` scans `*Columns.ts`). The service behind the list must accept the whole
   operator set (`in`, `notIn`, `Not specified`, groups where the entity has them), or the list is not done.
   A column whose value the DTO hides from some callers (sales plan manager) is visibility-gated, not plain: its
   server filter matches only rows the caller may see the value on, else the filter leaks the hidden value.

3. **Every filter shown in the UI must be backed by a real server-side (or, for a justified
   bounded/exempt list, real client-side) filter — never a funnel icon with nothing behind it.**
   Before adding `filterConfig` for a column, confirm the backend query actually supports
   filtering by it (a `search`/`status`/whatever arg on the GraphQL query, applied in the
   resolver/service — see `PaymentListOptions.search`, `plugin-acquiring`'s
   `payment-attempt.service.ts`, for the pattern: `payment.number ILIKE :search`). If the
   backend doesn't support a filter yet and the column genuinely needs one to meet this standard,
   **add the backend support as part of the same change** (schema field + resolver/service filter
    - a unit test per the `test-design` skill) — don't ship a filter icon that silently does
      nothing, and don't skip the filter just because backend work is required.
      A `filterConfig: { type: 'none' }` is only correct for a column the backend genuinely cannot
      filter by (state that clearly, in a code comment, same as `ProformaInvoicesListTable.vue`'s
      `amount`/`order` columns) — not as a default for "haven't checked yet."

4. **A status/enum-shaped column gets a `status`-type filter with real badge variants**, driven by
   a single-source-of-truth `*_BADGE_VARIANT` map in the relevant `api/*.ts` file (the
   `frontend-rules` skill's ui-kit rule) — never a plain unstyled `<select>` for something that renders as a colored badge
   in the cells.

4a. **A quick-filter "view chip" row above the table (the segmented All/Unpaid/Partially paid/…
pills — see `OrdersList.vue`'s `#view-chips` slot) that represents the same states as a
colored row badge must reuse `@mivend/ui-kit`'s `MvFilterChips` with each chip's `variant` set
from that same `*_BADGE_VARIANT` map from point 4 — never a bespoke `<button>` + scoped CSS in
the page/tab component (that's both a duplicate of `MvFilterChips` and a `frontend-rules`
ui-kit rule violation), and never a chip row that's always green-when-active regardless of what it
represents. Real incident this fixes: the former customer card orders and
proforma invoices tabs' view chips each had their own bespoke button styling that only
ever went green on selection, while the row badge one column over for that exact same status
could be neutral/warning/danger — "Unpaid" and "Cancelled" looked identical in the chip row
despite being different colors in the table. See `MvFilterChips.vue`'s own doc comment and
`OrdersList.vue`/`ProformaInvoicesList.vue`'s `chips` for the reference
shape. A chip with no corresponding status color (e.g. "All") just omits `variant`.
Each chip's count comes from a real lean server COUNT (`options: { take: 0 }`, one GraphQL
request with an alias per chip — see `api/proforma-invoices.ts`'s `fetchProformaInvoiceViewCounts`,
`api/customers.ts`'s `fetchCustomerOrderViewCounts`/`fetchDiscountGrantViewCounts`,
`api/payments.ts`'s `fetchPaymentViewCounts`), never a count derived client-side from
whatever page happens to be loaded (that's the same "fetch everything, compute in JS"
antipattern the `backend-plugin-rules` skill's Pagination rule forbids, just applied to a count instead of a
list).
A `take: 0` count is only lean if the backend list goes through `getPageAndCount()` (`shared`); a bare `getManyAndCount()` hydrates every row for it.
**If the status enum has more than ~5-6 values, curate the chip set instead of one chip per
enum value\** — a chip row isn't a replacement for the column's own status filter dropdown,
it's a handful of the most operationally relevant shortcuts. `CustomerPaymentsTab.vue` is the
reference for this: `PaymentAttempt.paymentStatus` has 10 values, but the chip row only
surfaces All/Captured/Pending/Failed/Refunded (`fetchPaymentViewCounts`'s own doc comment) —
the rest stay reachable through the table's own status column filter. `CustomerDiscountsTab.vue`
is the reference for the opposite case: only 3 real statuses, so every
`DISCOUNT_GRANT_STATUS_OPTIONS` value gets a chip, no curation needed. Don't default to "all
values" just because it's less thinking — a chip row with 8+ options is exactly the "pestrit"
(visually noisy, rainbow-of-colors) result this pattern exists to avoid.
`MvFilterChips` itself has no external margin (by design — see its own doc comment): when it
sits inline in `MvAdvancedDataTable`'s `#toolbar-start` slot next to the search box (this
table shape), no extra spacing is needed since the toolbar row is already
`align-items: center`; a page that renders it as its own standalone block above a table (e.g.
`DiscountsPage.vue`) adds the spacing itself at the call site. Real incident this fixes: an
earlier version of `MvFilterChips` had a baked-in `margin-bottom`, which — once the component
started being used inline in the toolbar too — visibly pushed the chips upward relative to the
search box, because `align-items: center` centers a flex item's *margin box\*, and a one-sided
bottom margin shifts the visible content off-center within it.

4b. **Every list has a Views control, counted status chips, a preset filter where it is embedded; a row opens the entity card**
(see `docs/ui-standards.md`, "Manager list tables").

- Loading: the list passes `loading` to `MvAdvancedDataTable`, which shows the shared skeleton (rows or phone cards)
  and sets `aria-busy`; never add a page-level spinner or skeleton. Counted chips set `countLoading` on every
  chip while their counts load, so the pills show a placeholder instead of a stale or missing number.
- The Views control is `components/TableViewsMenu.vue` placed in `MvAdvancedDataTable`'s `#toolbar-end`, with a
  unique `viewsKey` and the table's `capture`/`apply` pair (filters, sort, search term, column order, hidden
  columns). It uses `useTableViews` and the `saved-views` storage (`tableViews`, `saveTableView`,
  `updateTableView`, `setTableViewDefault`, `deleteTableView`); never a separate "saved views" panel on the
  page, never a per-page copy of the logic.
- Views are personal or team-wide. Team views are created, edited, deleted and made the team default
  only with `ManageSharedTableViews` (the control hides the actions otherwise, the server enforces it);
  everyone applies them. Opening a list applies: link filters, then the person's remembered choice, then
  the team default, then the built-in state. A team view stores UI state only, never data.
- Chips carry `count` from one grouped `take: 0` query whose filters come from the same builder as the list
  (see `api/orders-counts.ts`); the most operational chip is first with `emphasis`. Chips replace KPI tiles
  and attention banners that show the same numbers.
- `MvFilterChips` needs no overflow prop: it keeps two rows and hides the rest behind `More N` on every viewport.
- No default quick panel: row click opens the card, the identifying cell is a link. Give columns a `priority` (higher is kept) with `minWidth = width` for ones that must not truncate.
- The default visible columns must fit the page at 1360px with no horizontal scroll; the rest start hidden.

5. **Every column gets a deliberate `mobile` hint**, not a default/omitted one:
    - exactly one column (the identifying number, point 1) is `mobile: { primary: true }`,
    - at most one status-shaped column is `mobile: { badge: true }`,
    - a column that's genuinely desktop-only (e.g. redundant with what's already on the card, or
      low-value on a small screen) is `mobile: { hidden: true }`,
    - everything else renders as a normal label/value pair on the card by default — that's fine,
      but it should be a conscious choice, not an oversight. See
      `MvAdvancedMobileCardList.vue`/`advancedDataTableTypes.ts` in `@mivend/ui-kit` for the hint
      shape, and `OrdersListTable.vue`'s `ALL_COLUMNS` for a full worked example with all
      three hints in use.

6. **Server-side pagination unless the list is genuinely, structurally bounded** — see the
   `backend-plugin-rules` skill's "Pagination" rule for the exemption test (a fixed small set vs. anything that accumulates
   over the business's lifetime). If a table is exempt, say so explicitly in a code comment (see
   `CustomerDiscountsTab.vue`'s doc comment on `DiscountGrantResolver`) — don't let "no pagination"
   be silently indistinguishable from "forgot pagination." An exempt table still uses
   `MvAdvancedDataTable` for its rendering/mobile-card-view/visual consistency; it just doesn't
   need real `skip`/`take` wiring behind it.

7. **URL query-string sync for filters/sort/page** — see the `manager-portal-rules` skill and
   `useUrlSyncedState` (`packages/manager/src/composables/useUrlSyncedState.ts`). A table that's
   exempt from pagination (point 6) is not automatically exempt from this — if it has real filters
   a user would want to share/bookmark, sync them too.

8. **`page`/`pageSize` props threaded through correctly.** `MvAdvancedDataTable` requires a `page`
   prop (used by its built-in mobile card view's own pagination — see
   `MvAdvancedMobileCardList.vue`) even though the desktop `<DataTable>` tracks its own paginator
   cursor internally; don't forget to pass it from the owning `*Tab.vue`/`*Page.vue` down through
   the `*DataTable.vue` wrapper.

9. **The table's primary action button (create/add a new row) goes in `MvAdvancedDataTable`'s own
   `#toolbar-end` slot — right of the search box, left of the column-toggle gear icon — never in
   a separate header block above the table.** This is the standard toolbar the component already
   builds (search + view-chips on the left via `#toolbar-start`, action button + gear on the
   right via `#toolbar-end`) — see `CustomerDiscountsDataTable.vue`'s "New discount grant" button
   for the reference shape. Do not add a bespoke `<div class="*__header">` with its own title/count
   and its own button next to the table — that duplicates layout the component already provides
   and drifts visually from every other table (real incident: `CustomerTeamTab.vue`'s "Team
   members N" header + "+ Add team member" button lived in their own row above the table instead
   of the toolbar, both because the tab predated this component's `#toolbar-end` slot and because
   the row count was redundant information already visible from the table itself — fixed by moving
   the button into `#toolbar-end` and deleting the header entirely, matching `CustomerDiscountsTab.vue`).
   A row count in a title above the table is redundant with the table's own row/pagination display
   and should not be added back.

## Procedure

1. Identify the table's identifying column and confirm point 1 above.
2. Confirm point 2 above (number, then creation date, first) — add `createdAt` to the entity's
   GraphQL type if it isn't exposed yet.
3. For every column that should have a filter (per what the page's UI is supposed to let a user
   do), check the backend actually supports it — grep the resolver/service for the corresponding
   query arg. If missing, plan the backend change now, not as a follow-up.
4. Check every column has a deliberate `mobile` hint (or a deliberate absence of one). If the
   table has view chips above it, confirm they reuse the row badge's `*_BADGE_VARIANT` map (point
   4a) instead of a bespoke color/style.
5. Confirm pagination is either real (server `skip`/`take`) or explicitly exempted with a comment
   explaining why, per the `backend-plugin-rules` skill's bounded-list test.
6a. Confirm the table's filters use the standard filter builder over the shared server list filter engine (no bespoke filter UI or engine).
6. Confirm filter/page state is URL-synced if the table has real, user-facing filters.
7. Confirm the primary action button lives in `#toolbar-end` (point 9) and there's no separate
   header block with a title/row-count above the table.
8. If any backend change is needed, run the `test-design` skill for it before writing code.
9. Implement, then run the `final-check` skill (`make lint` + `make test`, plus
   `pnpm --filter './packages/plugins/**' build` if a plugin changed) before reporting done.

## Document cards: positions table

A document card (order, proforma invoice, payment, sales invoice, discount request) shows its positions with
`MvDocumentLines` and `MvDocumentTotals` from ui-kit, never a hand-made table or a second copy of it. The document type
supplies only columns, the mapping of its own problems to `DocFlag`s, the cell slots, edit mutations and totals rows.
How to plug in: `docs/ui-standards.md`, "Document lines kit"; reference: `OrderLinesTable.vue` (manager).

