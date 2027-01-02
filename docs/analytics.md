# Analytics

How the manager portal "Analytics" menu item is built. Tracked in #363. The catalog lists planned reports; the `orders`
report (#389) is the first one that returns data.

## Concept

- **Separate analytical store, ready results in the portal.** Long-term, reports are computed outside the transactional
  database in a store of their own (aggregates over settlement documents, orders and lines, refreshed on a schedule).
  The portal only shows ready tables and charts; it never aggregates raw documents on request. The store, the
  aggregation and the charts are not built yet, and their cost (storage, refresh load) is an open question.
- **Catalog model mirrors bulk operations** (`docs/bulk-operations.md`): every report is registered in code (key, title,
  description, area, permission, status, implementation note) in `packages/plugins/analytics`. The GraphQL admin query
  `analyticsReports` returns only the reports the caller holds the permission for. The portal shows them as cards
  grouped by area with a search field (`/analytics`), and each card opens `/analytics/:report`.
- **Status** is `planned | available`. All reports are `planned`; a planned report page shows the title, description,
  a "Planned" badge and the implementation note.
- **Permission `ReadAnalytics`** opens the section. Default roles: department head and general director, the roles
  that already read customer-wide data, and the manager (the rows are scoped, see below). Superadmin has every
  permission. The operator does not get it by default; a role is changed in the Admin UI.

## Scope rule for the reports to come

A catalog entry is not data. Once a report returns rows, the rows stay inside the viewer's counterparty scope
(`docs/access-control.md`), applied before any filter or aggregate, like the manager card. Reports by responsible
manager are scoped twice: only the managers the viewer may see, and only their customers inside the viewer's scope. A
partial view must say so (visible against total), as the manager card does.

Month-end overdue receivables feed manager and department KPIs; a report is planned (source: the analytics service).

## Orders report (#389)

The first report, `orders`, reads order amounts from the analytics service over gRPC
(`analytics.v1.OrderMetricsService/GetOrderTurnover`, contract v0.13.1, additive over v0.2.0; `order_metrics.proto` is unchanged since v0.10.1 apart from comments). The data is order turnover taken from the
integration service: the sum of order amounts, not sales documents; cancelled and deleted orders are not counted.

- **One report, many places.** The table is one shared component with filters and a dimension (customer, order
  manager, customer manager, point of sale, organization, or none) and a granularity (none, day, month). The customer and manager cards embed the same
  component with the entity as a fixed filter. This is the pattern for every later analytical table.
- **Server side only.** `packages/plugins/analytics` holds the client; the browser calls the admin API query
  `orderAnalytics`, never the analytics service. The consumer's copy of the `.proto` is `order-metrics.proto.ts`; keep
  it equal to the contract when the version changes.
- **Key.** One key per consumer. `ANALYTICS_GRPC_KEY_FILE` holds the PATH of the key file (read on every call, so a
  rotation needs no restart), never the key. `ANALYTICS_GRPC_ADDRESS` is `host:port` (TLS). Production mounts the host
  key directory read-only at `/run/analytics-keys` (`ANALYTICS_KEY_DIR`). Without either variable the report shows
  "not configured". Rotation and new consumers go through the owner of the analytics service.
- **Scope.** The key is not per user, so mivend applies the viewer's scope itself. The visible customers become the
  service's `customer_ids` filter (requested customers are intersected with them, more than 1000 are split into several
  requests and merged exactly; above 20000 visible customers the report fails with an explicit "too large" state). The
  manager dimension and manager filter keep only the managers the viewer's team visibility allows. A restricted
  viewer is told the numbers cover the visible customers only. The "visible against total" comparison from the
  scope rule above is not shown yet: it would need a second, unfiltered request.
- **Free-form filters (#396).** The Filters button is the standard filter builder. Its seven fields (customer,
  organization, point of sale, order manager, customer manager, product, manufacturer) take a name with a typeahead
  (`orderAnalyticsSuggest`, any length including empty: an empty query lists the first ten names, ten names, inside the viewer's scope). The browser sends the
  names; the server resolves them to ERP ids (a name matches the language-forgiving `searchKey` as "contains": case, e/yo, keyboard layout and transliteration are forgiven, see ui-standards.md "Language-forgiving lookup", #416; best hit first) and applies the viewer's scope on top, so ERP ids never reach the browser. A name
  that matches nothing returns no rows, never the unfiltered answer, and a name that is too broad (more than 200 matches
  for one value, more than 20 values or 1000 ids for one filter) answers the explicit "too large" state instead of totalling a partial set. The contract's filter lists are sent only when
  not empty. The "customer manager" dimension and filter follow the "main manager only" switch.
- **Pick objects (#404).** Each of the seven fields also offers "is one of": names picked from the same
  scoped typeahead (`MvFilterPicker`). The filter is sent with `exact: true` and the server matches whole names
  (case-insensitive) inside the viewer's scope, with the same caps and fail-closed answer; two objects with the same name
  are both matched. Several conditions on one field (contains and is one of) are OR-ed, and a condition that matches
  nothing makes the whole result empty.
- **Leave out and groups (#404, contract v0.8.1).** Every reference field also offers "is not one of", and the fields
  with a hierarchical catalog offer "in group" and "not in group": product (category tree), manufacturer (manufacturer
  groups) and customer (customer groups); sales offers customer groups. An exclusion matches whole names exactly like
  "is one of", resolved server side inside the viewer's scope with the same caps; names that match nothing exclude
  nothing (never an empty result). An exclude list is combined with the include list of the same field by AND and never
  widens the viewer scope. Groups are never expanded in mivend: the browser picks groups in a server-backed tree
  lookup (`orderAnalyticsGroupSuggest`, search by name, ten results shown as `Parent / Child`), sends our own group ids,
  the server translates them to ERP ids and the analytics service expands the sub-groups. A group that no longer exists
  selects no rows when included and excludes nothing when excluded. More than 1000 values in any list (names or groups,
  summed over the conditions of a field) answers the "too large" state, and so does a group list the service expands to more than 20000 members (gRPC `RESOURCE_EXHAUSTED`, v0.8.1: pick narrower groups). Product, manufacturer and category conditions of
  any kind, including exclusions, switch the table to line totals.
  Group trees come from data mivend already holds: manufacturer groups from `Manufacturer.parentExternalId` (set by the
  manufacturer stream; rows stay without a parent until the stream is re-sent), product categories from the category
  collections built by the category stream (`cat-<erp id>` slugs, not the product group mirror), customer groups from
  `CounterpartyGroupErp`. Group names are catalog data, not customer data; scope still applies to every result.
- **Group filters.** Manufacturer, product category, customer and counterparty groups and all exclusions are always on
  (orders `product_category_ids`, `exclude_product_category_ids`, `customer_group_ids`, `exclude_customer_group_ids`; sales
  `counterparty_group_ids`, `exclude_counterparty_group_ids`; contract v0.8.x, deployed in the analytics service). There is no
  switch. Customer and counterparty groups see only counterparties whose `group_id` the platform has already re-sent.
- **Shipment scheme and order status.** Two ordinary filter-builder fields, "is one of" / "is not one of", over the exact
  text the source sends (`shipment_schemes`, `exclude_shipment_schemes`, `order_statuses`, `exclude_order_statuses`, contract
  v0.10.1). They are not resolved to ids; values go through as typed, at most 1000 per list. Choices come from the admin
  query `orderAnalyticsFilterValues` (`ListOrderTurnoverFilterValues`), each with its order count; the empty value is shown as
  "Not specified" and matches orders the source gave no scheme or status. The counts are service-wide for the analytics key,
  not narrowed to the viewer's scope (the report itself still is). Matching is exact: when the source renames a value, the
  list shows the new one and a saved view holding the old one returns no rows. Without these filters the numbers are unchanged.
- **Customer manager dimension.** A customer with several managers is counted under each of them, so the rows of
  different managers must not be added together; orders of a customer without a manager fall into an empty id. For a
  restricted viewer the rows keep only the managers the team visibility allows, like the order manager dimension.
- **Product and manufacturer filters.** With either set, the service counts order lines, not orders: `order_count` is
  the orders with at least one matching line, the table shows the line quantity and line amount instead of the order
  amounts (the amount basis follows the order, so it is not comparable with the with-VAT turnover). The manufacturer
  filter matches the product's direct manufacturer only and returns nothing until the analytics platform has seeded
  the catalogs of that environment.
- **Failure.** The report returns a state (`OK`, `NOT_CONFIGURED`, `TOO_LARGE`, `UNAVAILABLE`), never partial rows.
  A bad request is a user input error. The key never appears in logs or messages.

`CounterpartyTurnoverPort` (special terms estimate, marketing activity results) answers named customers from sales slices.
With `customerErpIds: null` (every customer, only for a viewer without a customer restriction) it reads the same sales
lines from `GetGrossProfit` revenue without a customer filter, since a slice needs a customer selector.

`CounterpartyMarginPort` (special terms payback) answers the gross profit of named customers over the lines with a known
cost, with the coverage counts. A customer outside the viewer scope, a row without profit (another currency), no line with
a cost or a failed read gives no figure. The payback is the volume growth `g = d / (m - d)` that keeps the gross profit of
the previous period after a discount `d` at margin `m`; with `m <= d` growth does not pay the discount back. It is
information only, and `specialTermsPayback` needs `ReadAnalytics` and `ReadConfidentialPriceTypes` (the figure reveals
the margin).

## Slices by product range (contract v0.17.0)

`analytics.v1.OrderSliceMetricsService/GetOrderTurnoverBySlices` returns order-line turnover per slice: customers (by id or
counterparty group) x a product condition (products, manufacturers, manufacturer groups, categories; OR inside a list, AND
between lists) or its complement (`negate_condition`) x a validity by order date. Rows are keyed by `(slice_id, period_start)`
with `product_quantity`, `product_amount`, `lines_without_amount` and `order_count` (unset for a negated slice). The consumer's
copy of the proto is `order-slices.proto.ts`; the client is `OrderSlicesClient` (same key file, address and credentials as
the order client).

`OrderSliceAnalyticsService.query` is the only entry point for other plugins:

- **Scope.** The customer ids of every slice are intersected with the viewer's visible customers (as in the order report);
  a slice left without customers is dropped and `limitedToVisibleCustomers` is set. Slices take ERP customer ids only: a
  group-only slice cannot be cut to the viewer's scope, so it is not offered.
- **Manager slices (v0.17.0).** A slice may select by `counterpartyAnyManagerIds` (customers listing the manager, main or
  not, as the order report without "main manager only") instead of customer ids. The viewer's team visibility cuts the
  managers and the visible customers are added beside them; a slice with nothing left is dropped, never sent wider. The
  manager ids count toward the id limits. The main-manager selector (`counterparty_manager_ids`) is not used.
- **Budgets.** At most 80 slices and 50,000 ids per call (the service allows 200 slices, 10,000 ids per list, 50,000 per
  request, and answers `DEADLINE_EXCEEDED` after 25 s). A slice with more than 10,000 customers is split into disjoint
  chunks and the rows are added back exactly (decimal strings, never floats). A condition list above 10,000 ids, a slice above 50,000 ids, or more
  than 25 calls, answers `TOO_LARGE`; so does `RESOURCE_EXHAUSTED`. Calls run one after another; a failed call never
  gives a partial total.
- **One read, many queries.** A caller can pass one shared scope (`visibleScope`, the visible customers read once) and one
  call budget (`newSliceCallBudget`, 25 calls) to every query of a read; a query that would pass the budget answers `TOO_LARGE`.
- **Retry.** `ABORTED` (orders changed while a complement was calculated) is retried up to three attempts in all.
- **States.** Same as the order report: `OK`, `NOT_CONFIGURED`, `TOO_LARGE`, `UNAVAILABLE`; `INVALID_ARGUMENT` is a user input error.
- **Groups.** Category and customer group ids are expanded with their subtree by the service, as in the order report.
  `resolveGroups` translates our own ids to ERP ids with the report's caps (1000 per list); a requested filter that
  resolves to no group is reported as `empty` and must never be sent as an unrestricted condition. Counterparty groups always
  go beside customer ids (AND).
- **Conditions** (`property_filters` v0.13.0, `include_conditions` / `exclude_conditions` v0.14.1) carry the product
  rules of KPI product sets and of territory ranges (`docs/product-selection.md`, "Territory facts"); their ids count
  toward the id limits. The property and product filters v0.14.1 added to the other calls are not in our copies.
- **Sales basis** (`basis = SALES`, v0.14.1): realization lines net of returns, revenue without VAT, services and sales
  corrections not counted. The service scans all organizations when none is named (about 7 s for a month, 8 s for a
  year), runs these calls one at a time under a 25 s deadline (a call without organizations is therefore split in code into groups of 3 organizations, rows summed, #459/#460) and may switch the basis off (`UNIMPLEMENTED`). We send at
  most 40 slices per call and 4 calls per fact read, cut periods into parts of at most 12 months and send them one by
  one; any failed or too large call gives no figure. `order_count` of this basis can be slightly low in the service
  (and is unset for negated slices), so `OrderSliceAnalyticsService` returns none. The manager portal waits 120 s for a
  fact and sends it once. Deploy prerequisite for waits beyond 60 s: the host proxy in front of the manager portal needs
  `proxy_read_timeout 130s` on `/admin-api` like the portal template; without it the host default cuts at 60 s (a read of
  4 sales calls, about 35 s, fits).

The consumers are the sales plan facts by product range and by product rules (`docs/sales-planning.md`); the contract pin in `infrastructure/service-contracts.json` is v0.36.1 (history: 0.22-0.28 only add messages and values, nothing consumed changed; v0.29.0 adds the retro bonus fields and v0.31.0 the discount fields of gross profit, consumed by the discounts and retro bonuses report below; v0.30.0 adds sales lines); the slices copy is v0.21.0 (v0.18.0 comments only; v0.21.0 adds `contract_ids`, `split` and `SliceTurnoverRow.contract_id` for basis SALES, consumed by contract commitments, `docs/contract-ownership.md`). `SalesLinesService.ListSalesLines` (v0.33.0, copy in `packages/plugins/analytics/src/sales-lines`; `weight_kg` feeds the volume rebate and weight commitments, `docs/contract-commitment-tracking.md`) gives the realization and return lines behind a rebate settlement (`docs/rebate.md`, "Settlement lines"); the pin is not moved by it. The pin is v0.36.1 (v0.34.0 to v0.36.1 only add services; v0.36.x adds `PlanFactService.GetPlanFact`, one call of facts per group and month with the group members as dated intervals, for the plan fact history modes and the consolidated fact, not consumed yet (#471); `PaymentCycleService.GetPaymentCycle`, copy in `packages/plugins/analytics/src/payment-cycle`, gives the median days from a sale to the payment that closed it per counterparty; the initial limits tool takes the term from it, `docs/contract-ownership.md`). `CustomerBaseService.ListUnitActivity` is consumed by the fading customers list below; `GetActiveUnitCount` is consumed by the count KPI fact below. The `GetSalesTurnover` copy is the whole contract file: product and brand filters, the `COUNTERPARTY_SET` dimension (one row per named set, for example one partner) and the `MANUFACTURER` dimension (one row per brand, line revenue without VAT). `SalesDynamicsService.GetSalesDynamics` (copy `sales-dynamics.proto.ts`, `SalesMetricsClient.getSalesDynamics`) wraps the same request and returns the current amount with `previous` and `year_ago` (amount, delta, percent; percent empty when the base is zero) for the sales tile and the monthly charts (#490, #488). `SalesConcentrationService.GetSalesConcentration` (contract v0.26.0, copy `sales-concentration/sales-concentration.proto.ts` taken at v0.35.0, `SalesConcentrationClient`) ranks the counterparties of the caller's visibility scope by net sales for the dashboard tile (#493): one ranking per currency, shares and classes exactly as the service returns them (never recomputed), the class thresholds from the `concentrationClassAPercent` / `concentrationClassBPercent` global settings (default 80/15, shown on the tile); the owner changes them only in the Vendure dashboard, on the settings page, by an administrator with settings rights (GlobalSettings custom fields are not edited anywhere else), 100 rows per currency and a `cut` flag when the ranking is longer; a scope of more than 1000 counterparties is sent as one set per counterparty (at most 10000, beyond that the tile answers TOO_LARGE). The call has a 10 s deadline, a 5 minute single-flight cache keyed by scope, window, thresholds and limit, and a failure is the named UNAVAILABLE state. The card reads 24 whole months in one monthly `GetSalesTurnover` call (the chart draws the last 6 or 12 as an area line, the year before each shown month is the year-ago line; months after the current one are null, not zero). The tile is one `GetSalesDynamics` call over the last month when it is complete; while it is the current month the tile, its deltas and percents compare days 1..N (N is today's day in Europe/Moscow) with days 1..N of the previous month and of the same month a year ago, read as three parallel `GetSalesTurnover` calls with granularity `NONE` (a shorter month caps N, so 29 Feb counts as 28 Feb); the chart call runs in parallel, a failed tile read keeps the chart, and the cache key carries N. An empty percent (zero base) is shown as "New turnover", never as 0 %. `tile.windowDays` is N for a month-to-date tile and null for a whole month.

## Sales report (#397)

`analytics.v1.SalesMetricsService/GetSalesTurnover`, contract v0.5.0 (v0.4.0 and v0.4.1 are retracted; do not use them). Sales are
posted realization documents; net sales = sales - returns + corrections; returns and corrections are also shown separately.
Same client, key and scope rules as the orders report.

- Dimensions: none, customer, organization, contract, customer manager (a customer with several managers is counted under each,
  so rows are not added across managers). Filters are the same four entities, typed as names and resolved server side inside the
  viewer scope; a name that matches nothing gives no rows, a too broad name answers `TOO_LARGE`. Contract v0.8.0 adds the exclude
  lists (customer, organization, contract, customer manager; live) and customer groups (live). Sales rows
  of the customer manager dimension drop only the excluded managers' rows.
- The UI always says the figures are preliminary: the signs and meaning of the amounts per document kind are not yet confirmed by
  the ERP side.
- Currency is a column and a grouping. The same currency can arrive as an id, a numeric code or empty until the platform issue is
  resolved; those groups are never merged or summed in mivend. The response lists `unresolved_currencies`; the UI shows them.
- Other signals shown: documents without amount, posted corrections without register effect yet, and the part of the amount whose
  documents state the total without VAT (not converted by the service).
- Test double: the in-process echo server answers both services (`startEchoOrderMetricsServer`).

## Amounts, currency and export (#402, #403)

- Amount cells are plain localized numbers; the currency is its own column and is never glued to an amount. Both reports resolve
  the currency id or numeric code to its alphabetic code on the server (`SalesCurrencyResolverService`, then `toAlphaCurrency`;
  an unknown value stays as received) before merging rows, so one currency is one row.
- Every report has an Export button (`AnalyticsExportButton`) that builds a CSV from the report's row model in the browser: the
  whole current result (period, grouping, dimension, filters and title search, all pages), no new server path, so the viewer
  scope and limits are the report's own. UTF-8 with BOM, `;` separator, CRLF, headers in the current language; amounts are exact
  decimal strings with a dot, periods ISO, counts numbers, currency alphabetic. Text cells starting with `=`, `+`, `-` or `@` are
  prefixed with `'`. Notes (preliminary data, limited to visible customers) are appended as a trailing row. A new report reuses
  `api/csv.ts` and `analyticsExport.ts`.

## Report catalog

| Key | Area | Idea | Parameters | Data source candidates |
| --- | --- | --- | --- | --- |
| `sales-dynamics` | sales | Sales per period against the previous period and the same period of the previous year | period, granularity | Settlement documents by category (sale, less return) |
| `sales-dynamics-by-brand` | sales | Same per brand; chips pick the key brands | period, granularity, brands (read from the brand entities) | Line-level sales with the brand of the product |
| `churned-customers` | customers | Customers whose purchases fell against the previous period or who stopped ordering | drop threshold (percent), silent days, period | Settlement documents per counterparty |
| `churned-customers-by-brand` | customers | Customers whose purchases of a brand fell | same as above, plus brands | Line-level sales with the brand |
| `assortment-churn` | customers | Per customer, the items it used to buy and stopped buying. Future: no data yet | window of "used to buy", silent days | Purchase history per customer and item (not held today) |
| `new-customers-funnel` | customers | Registered, first order, repeat order | cohort period | Portal registration date, order history |
| `overdue-receivables-month-end` | receivables | Month-end overdue receivables, feeding manager and department KPIs (in development; source: analytics service) | month | none yet |
| `receivables-aging` | receivables | Overdue receivables of each customer in aging buckets | bucket borders, as-of date | Settlement plugin aging (`manager-card-aging`) |
| `customer-concentration` | sales | Share of the top customers, ABC split | top N, class borders, period | Sales per counterparty |
| `order-frequency` | sales | Orders per customer and average order value | period | Orders and sales documents |
| `sales-by-manager-at-sale` | managers | Sales by the manager responsible when the sale happened | period | Sales plus responsible manager history |
| `sales-by-manager-current` | managers | Sales of the customers a manager is responsible for today | period | Sales plus current assignment |

Thresholds (drop percent, silent days, top N, bucket borders) are report parameters, never constants in code. Brands
are database entities, never a hardcoded list.

## Open questions

- **Definition of churn.** Drop against the previous period, against the same period last year, or silence for N days;
  whether a customer with seasonal buying counts; the minimum previous volume below which a drop is noise.
- **Which document is a "sale".** Settlement documents have a data-driven `category` (sale, return, payment,
  correction, bonus, supplier, payroll; see `docs/customer-metrics.md`). Which categories count, and whether
  corrections that move turnover are included, must be fixed once for all reports.
- **Responsible at the time of sale versus current.** The first needs a history of assignments that mivend may not
  keep today; the issue text says analytics may need both, so both are registered as separate reports.
- **Brand per sale.** Brand lives on the product; line-level sales data from the ERP must carry the product to attach it.
- **Cost of the store.** Storage and refresh load of the analytical store, and where it runs.

The catalog texts (title, description, note, area) are server strings in English; the manager translates them by
report code (`i18n/<locale>/analyticsReports.ts`) and shows the server text only for a code it does not know yet.

## Charts (later, not in #396)

Charts will be widgets inside entity cards, on the same contract: the customer card (dynamics of one customer, month or
day, up to 5 years, one line per currency, optionally per manager), the manager card (turnover of the manager's
customers), a manufacturer card and product sales when a product card exists in the manager.

## Not implemented yet

- Every report in the catalog (all are `planned`).
- The analytical store, its aggregation jobs and refresh schedule.
- Charts and tables, report parameters UI, export.
- Brand chips and the brand source for the brand reports.
- Scoping of report rows by counterparty scope and manager visibility.
- The assortment churn data (no source yet).

## Fading customers (#464, contract v0.19.0)

`analytics.v1.CustomerBaseService/ListUnitActivity` returns, per customer, the last and first shipment day, shipment
days, the median gap, the net amount of the window, the days since the last shipment and a state (`ACTIVE`, `FADING`,
`LOST`, `NEW`) judged by the customer's own rhythm. Shipments are sales net of returns, without VAT. The consumer's copy
of the proto is `customer-base.proto.ts`; the client is `CustomerBaseClient`, the entry point
`CustomerBaseAnalyticsService.listUnits` (same key file, address and credentials as the other clients).

- **Everything comes from the service.** The states, the gaps, the days, the sort, the paging and the counts per state
  are the service's; mivend computes and post-filters nothing. The judging cycle is the service's
  `cycle_policy` (v0.19.0) with its defaults: a customer with 5 or more shipment days is judged by its own median gap
  (`OWN`), one with fewer by its own gap blended with the group cycle by weight n/(n+5) (`HYBRID`), one without a gap by
  the group cycle (`FALLBACK`); never below 7 days. Fading is above 1.5 cycles, lost above 3. The group cycle is the
  median of the own cycles of the customers in the same request. Only the fallback scope (`SAME_FILTER_SET`) is named in
  the request, no multiplier is sent. The row carries `cycle_days` and `cycle_basis`, shown in the list as "Cycle, d"
  with its basis. On the prod history 52-54% of the customers silent for 1.5 cycles buy again within 90 days and 42-46%
  at 3 cycles (analytics `docs/customer-base.md`), so the return is gradual; a stricter "lost" is a larger
  `lost_cycle_multiplier`, a service parameter we do not send yet. The new rule (fewer than 3 shipment days, 90 days)
  and the lost age (365 days) are unchanged. A customer with no shipment in the history window is not listed (the page tells how many customers are in
  scope).
- **Window.** The amount window is the last 90 local days (business time zone) and the states are judged as of today. All
  three bounds are whole local days, so every page of one list sends the identical request and the service cache
  (2 minutes) answers the next pages. Each distinct request recomputes the list in the service (about 4-6 s).
- **Paging.** The service pages forward by token, 1000 rows per request (the maximum); mivend follows tokens until the
  asked rows (`skip + take`) are in and cuts them. The total is the sum of `state_counts` over the chosen states.
- **Scope before the call.** The id set sent is the customers of the caller's visible territories (primary members open
  today; own territories, plus the ones led or served by the reporting team, `docs/territories.md`), cut by the
  counterparty visibility (`visibleErpIdsSql`) and by the filters (customer name and customer group with subgroups,
  territory name, assignee with the assignee's whole reporting team, search). An empty set never reaches the service
  (an empty `counterparty_ids` means everybody). More than 50,000 ids is `TOO_LARGE` without a call.
- **Failure closes.** `RESOURCE_EXHAUSTED` (the service limit is 100,000 units) is `TOO_LARGE`; an unreachable or erroring
  service is `UNAVAILABLE`, a missing key `NOT_CONFIGURED`; the page shows a translated reason and no rows, never a
  partial list.
- **Rights.** The admin query `fadingCustomers` needs `ReadTerritories` and `ReadAnalytics`. The page is
  `/analytics/fading-customers`, a report of the Analytics catalog (`fading-customers`, needs both rights). It is a work list: no stored statuses, no tasks, not a KPI, not in
  plans. The "lost customers" 60/90/180 rule of the manager card (`docs/manager-card.md`) is a separate, unchanged rule.

## Gross profit (#459)

`analytics.v1.GrossProfitService/GetGrossProfit`, contract v0.31.0 (the copy); the consumer's copy of the proto is `gross-profit.proto.ts`
(imports the shared `PropertyFilter` and `Granularity`), the client is `GrossProfitClient` (same key file, address and
credentials as the order client). Sales basis only (`ORDERS` is `UNIMPLEMENTED`). A row carries `revenue_net`,
`covered_revenue_net`, `cost`, `gross_profit` and a `coverage` message; cost and profit are empty strings in a row that is
not in the management currency and are mapped to null, coverage counts lines with and without a cost by reason.

`GrossProfitAnalyticsService.query` is the entry point: customers are required, cut to the viewer's visible customers
(`limitedToVisibleCustomers`), sent in parts of 1000 customers or product ids (disjoint, so figures and counters add up
exactly), codes of one currency merged, `RESOURCE_EXHAUSTED` answers `TOO_LARGE`. The shared call budget of a read applies. The consumer is the sales
plan fact (`docs/sales-planning.md`, "Gross profit fact (#459)"). Organizations are sent as the KPI names them (empty means
all); an empty list is sent as is, never split by organization: every call names its customers and a month over three of them answers in about 1 s on the integration contour (45 organizations there made the old split exceed its 36-organization cap and answer too large). The budget counts one call per customer part, window and selection part; any error fails the whole read.
Since analytics v0.29.0 `gross_profit` is already net of the retro bonus; mivend never subtracts rebates itself, so a consumer must not subtract them a second time.

## Discounts and retro bonuses report (#504)

Catalog report `discounts-bonuses` (right `ReadAnalytics`; the partner breakdown and the partner filter also need `ReadPartners`),
admin query `discountBonusReport`, page `/analytics/discounts-bonuses`. Net revenue and the retro bonus come from
`GetGrossProfit` with granularity `NONE` and one dimension (manufacturer, or counterparty rolled up to partners in code); only
`revenue_net` and `retro_bonus` are read, never the cost or the profit (distorted for some products). The bonus share is
`retro_bonus / revenue_net`; the discount share is `discount / (revenue_net + discount)`, the list revenue base of the Analytics `discount_percent`. The revenue is net revenue from the analytics service and excludes sales corrections, so it can differ from the Sales report (the page says so in a caption). A row of another currency has no retro bonus: it is counted (`otherCurrencyRows`) and left out.

- **Scope.** The counterparty list sent is the viewer's visible counterparties (`visibleErpIds`, the reporting hierarchy and
  grants) narrowed by the typed names, the picked partners' members and the filters; a filter that matches nothing answers
  empty without a call. Counterparty and manufacturer groups are sent as groups (whole subtree, expanded by Analytics).
  The partners plugin registers `ReportPartnerAdapter` into `ReportPartnerPort`; both answers (members of a partner,
  partner of a counterparty) are cut to the partners the viewer may see, and a missing source fails closed.
- **Speed.** Raw Analytics answers are cached 10 minutes by the exact request sent (the cut customer list is part of the key,
  so viewers never share an answer); up to 4 calls run in parallel, more than 25 calls is `TOO_LARGE`. The whole read has a 3 s budget: each call gets the time left, and when it runs out the answer is `UNAVAILABLE` with `timedOut: true` (never partial figures). The first failed call stops the launch of further calls. Identical concurrent requests both call Analytics (no single flight; the cache is per exact request and filled after an answer). In the partner breakdown, counterparties without a partner the viewer may see form one row with `withoutPartner: true` and empty id and label.
- **Discounts.** Contract v0.31.0 adds `include_discounts` to `GetGrossProfit`; the report sets it on every call and reads
  `discount` (without VAT, negative on returns, in the row currency) from the same rows as the revenue and the retro bonus,
  so filters, buckets and the customer cut are identical. An analytics service that has no such field answers with empty
  discounts: `discountsState` is `NOT_CONFIGURED`, the discount fields are null and the page has no discount columns (never
  zero). A failed call closes the whole report like the other figures. Lines whose discount cannot be derived
  (`discount_lines_unknown`) are not in the figures, so the discount and its share are a lower bound; the result carries the
  count (`discountLinesUnknown`) and the page shows it as a warning, never silently. The discount figures are refreshed by Analytics every two hours (revenue is live), so the discount
  share can lag the revenue of the last hours.

## Active unit count (#464 stage 2, contract v0.18.0)

`CustomerBaseService/GetActiveUnitCount` counts the distinct customers whose net shipments (sales minus returns, no VAT,
no services) in a month are above zero and at least the threshold. The entry point is
`CustomerBaseAnalyticsService.countActiveUnits` (client `getActiveUnitCount`); the consumer is the count KPI fact
(`docs/sales-planning.md`, "Count KPIs").

- **Request.** Unit `COUNTERPARTY`, basis `WITHOUT_VAT`, granularity `MONTH`, no split, the management currency;
  `criteria.threshold` is a decimal of major units, empty for any positive net. The product, brand, group, organization
  and customer-group filters are `criteria` lists (ANDed on the lines before a unit amount is summed). The customers are
  `unit_sets` (one set per distinct member list, `set_id` unique), never `criteria.counterparty_ids`; a call sends at
  most 50,000 ids over all sets, more is `TOO_LARGE` without a call (the consumer packs sets into calls first).
- **Rows.** A row is per set and month; a missing row is zero. The bucket start is read as a month through
  `start + 12 h` in UTC, so a local and a UTC midnight give the same month.
- **Failure closes.** Same mapping as the list: `TOO_LARGE`, `NOT_CONFIGURED`, `UNAVAILABLE`; no rows, never a partial figure.
- **Test double.** `startEchoOrderMetricsServer` records every request (`activeCountRequests`) and answers one row per set.

### Split of the active unit count (#464 stage 4, contract v0.19.0)

`split_dimension` (`MANUFACTURER`, `PRODUCT_CATEGORY`, `COUNTERPARTY_MANAGER`; `main_manager_only` is not used) makes
`GetActiveUnitCount` answer a row per set, month and dimension value; an empty `dimension_id` is a counterparty without
a link (no manager). The consumer sends one dimension per call, for one month, through the same count read as the plain
fact. A unit can be active in several values, so rows of one split are never added up. Names come from the masters by
ERP id (brand: manufacturer, category: the `cat-<ERP id>` collection, manager: administrator by ERP id).

### Delivery-point units (#464 stage 5, contract v0.20.0)

`ActivityCriteria.unit` may be `DELIVERY_POINT`: the unit is `<counterparty>/<address id>` for a point and the plain
counterparty id for lines without an address. `ListUnitActivity` rows carry `counterpartyId` and `deliveryPointId`
(null for a unit without an address); join a point to `TradingPoint` by counterparty and `deliveryPointId`, never by
text. A count KPI chooses its counting unit (`counterparty` or `delivery-point`); a territory can plan both, shown as two
separate measures. The point fact is one call per member set: the members are a line filter (`counterparty_ids`), no
unit sets. The base is the active trading points of the members as of now (not at plan freeze) plus one unit per member
counterparty for its address-less lines, so the fact can never exceed the base.

## Order frequency and average order (#494)

`OrderFrequencyService.GetOrderFrequency` (contract v0.36.1, copy `packages/plugins/analytics/src/order-frequency/order-frequency.proto.ts`, client `OrderFrequencyClient`, same key file, address and credentials as the order turnover) gives per customer the number of orders, the amount, the average order and the median days between ordering days. The figures are orders (all non-cancelled), not sales documents, and are never computed in mivend. Query `ownOrderFrequency(input)` (right `ReadAnalytics`) reads the caller's visible customers (one call, sets of one customer above 1000 ids), asks for `limit + 1` customers (default 20, at most 100) to know whether the list is cut, keeps one figure per currency (no sum across currencies), leaves the median empty (`null`, shown as "not enough orders", never 0) for one ordering day, names only customers the caller may see, and caches identical reads for 5 minutes (10 s deadline, states `NOT_CONFIGURED`, `TOO_LARGE`, `UNAVAILABLE`). The dashboard tile is `OrderFrequencyPanel`; pages that need the same table (planning, territories) reuse `components/order-frequency/OrderFrequencyBody.vue` with `useOrderFrequency`.

## Top partners (#365)

The dashboard ranks the caller's partners by net sales of the last 12 months, attributed by the current partner of each
counterparty. The first pass returns one row per set (partner) and currency, and the analytics service caps a result at
5000 rows. With about 2900 partners holding an open link, two currencies for most partners would pass the cap and the tile
would show TOO_LARGE. This is the known headroom; a narrower read (a partner filter, or a server-side top-N) is the next
step when it is reached.
