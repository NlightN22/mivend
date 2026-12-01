# List filter inventory (manager portal)

Every filter of the portal, with the plan to move select-like and entity-like ones to the one multi-value picker (see "Filter picker" in docs/frontend.md). The `done` column is for walking through the conversion. Storefront: no `filterType`/MvFilterBuilder/MvColumnFilter in `packages/storefront/src` (grep empty). No column uses `filterType: 'id'`; the `id`-kind server fields (`counterpartyId`, `contractId`, `orderId`) are only used as pinned args, never as user filters.
Already `reference` with in/notIn and excluded: customers `shortName` (customersColumns.ts:58-62), analytics entity columns `customer/product/manufacturer/...` (orderAnalyticsFilter.ts:36-52).

## 0. How the machinery works today (facts every row relies on)

- Builder operator sets: `OPERATORS_BY_TYPE` ui-kit/.../MvFilterBuilder/filterOperators.ts:6-23 (select = eq,notEq,in,notIn; reference = contains,in,notIn,inGroup,notInGroup; string includes eq/notEq).
- `inGroup`/`notInGroup` in the shared engine match the chosen counterparty groups and all their subgroups (`groupSubtreeSql`); a list that declares `group` gets this without extra code.
- The counterparty group picker (`counterpartyFilterSuggestions` with `group: true`) answers `id:path (count)` tokens: the ancestor path and the subtree size among the counterparties the viewer may list. The bulk activation wizard's company column uses it, and its selection criteria carry the same filter to the server.
- Select UI: `kind==='single'` -> MvSelect (searchable only if >8 options, SEARCHABLE_OPTION_COUNT=8, filterOptionsByQuery.ts:3) MvFilterEditor.vue:108-114; `kind==='multi'` + select -> MvMultiSelect with STATIC options (:177-183); `multi`+reference -> MvFilterPicker (was MvSuggestMultiInput) typeahead (:169-176). Typeahead needs >=2 chars (useSuggestions.ts:8 SUGGEST_MIN_CHARS=2), shows max 10 (:10), so "first 10 on open" is a UI change, not just columns.
- Labels: select eq/notEq read "is / is not" (filterOperators.ts:55-58), reference in/notIn read "is one of / is not one of" (:60-65).
- Column -> FilterColumn: toFilterColumns (advancedDataTableTypes.ts:60-76); condition -> server filter: toVendureFilter (filterToVendure.ts:79-92; in/notIn pass the array through, :52-54).
- Server shared engine `packages/shared/src/list-filter-engine.ts`: string kind supports eq/notEq/contains/notContains/in/notIn (:112-135; `notIn` includes NULL rows :133-134), id kind in/notIn (:136-145; `notIn` EXCLUDES NULL), per-field `operators` whitelist (:107), `maxValues` cap only where `limits` set (:89-95; counterparty-list-query.ts:101 and power-of-attorney-list-query.ts:45 = 100). `suggest` whitelist only on `FieldSpec.suggest` (:30-32). No way to express "in (...) OR IS NULL" for one field (AND of in + isNull is empty); `_or` is disabled for counterparty (counterparty-list-query.ts:100), power of attorney (:44), discount registry (discount-registry-list-query.ts:57).
- Persistence: URL `filters=col:op:v1,v2;...` via conditionsToQuery/conditionsFromQuery (filterQuery.ts:29-75); both drop any condition whose operator is not in `operatorsFor(column)` (sanitizeConditions :39-44). Saved views store the same condition JSON server-side (tableViewState.ts:20-60, restored through sanitizeConditions, e.g. customersList.ts:68-71, approvals-list.ts:158-160). Old `eq`/`notEq` conditions would silently vanish after the operator set changes.

Legend: CONVERT = move to multi in/notIn picker with current server; NEEDS-SERVER = server accepts only one value / no `in`, or lookup missing; KEEP = not select-like. `[E1]` = nullable field, needs "Not specified" -> engine change E1 (section 5). `[E4]` = typed entity name without a lookup (needs SuggestSpec).

## 1. Inventory

### 1.1 Customers `/customers` (also manager card "Customers" tab, ManagerCardPage.vue:74-78)
Client: components/customers/customersColumns.ts. Server: counterparty/src/counterparty-list-query.ts (list engine; `in/notIn` allowed on all text fields :31-34).

| # | key / label | file:line | type | operators | options | nullable | server field + application | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| C1 | inn / INN | customersColumns.ts:65-75 | string+suggest | contains,notContains,eq,notEq,isNull,notNull | typed (customerSuggest) | yes | `inn` :49 engine, in/notIn accepted | DONE picker (reference, in/notIn, Not specified); typed text stays in the toolbar search | [x] |
| C2 | manager | :77-88 | select (only when managers loaded) | eq,notEq | loaded list + `unassigned` sentinel | yes | `managerErpId` :52 engine, in/notIn accepted, lower-cased; `unassigned` -> `isNull` in customersFilter.ts:19-20 | DONE picker | [x] |
| C3 | branch | :90-100 | select | eq,notEq | loaded list + `unassigned` | yes (NULLIF) | `branchId` :58-62 engine, eq/notEq/in/notIn; same sentinel customersFilter.ts:19-20 | DONE picker | [x] |
| C4 | group | :103-112 | string | contains,notContains,eq,notEq,isNull,notNull | typed | yes | `erpGroupLabel` :63 engine, in/notIn accepted, NO `suggest` spec | DONE picker (reference, suggest erpGroupLabel) | [x] |
| C5 | innStatus | :115-125 | select | eq,notEq | static enum (ok/missing/duplicate) | no (computed CASE :64-68) | `innStatus` engine, in/notIn accepted | DONE picker | [x] |
| C6 | portalState | :127-139 | select | eq,notEq | static enum | no (CASE :74-78) | `portalState` engine, in/notIn accepted | DONE picker | [x] |
| C7 | creditLimit | :~150-160 | number | eq,gt,gte,lt,lte,between | - | - | :79 | KEEP (number) | [x] |
| C8 | creditBalance | :~162-172 | number | same | - | - | :80 | KEEP (number) | [x] |
| C9 | lastOrder | :~190-196 | date | default | - | - | :81-85 | KEEP (date) | [x] |
| C10 | isActive | :~198-206 | boolean | default | - | - | :86 | KEEP (boolean) | [x] |
| C11 | contractScan | :208-216 | boolean | eq | - | - | `hasUnscannedActiveContract` :87-91 | KEEP (boolean) | [x] |

View chips (`view` = portalState): customersList.ts:76-80 `portalState: {eq: view}` merged beside builder; server-only, KEEP.

### 1.2 Orders `/orders` (also customer card and manager card Orders tab)
Client: components/orders/ordersColumns.ts, OrdersListTable.vue:70-76 (injects options), api/orders-filter.ts. Server: erp-order/src/order-list-query.ts (engine; `select()` = eq,notEq,in,notIn :27-30).

| # | key | file:line | type | operators | options | nullable | server + application | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| O1 | code | ordersColumns.ts:13-24 | string | contains,notContains,eq,notEq,isNull,notNull | typed | no | `code` :34-39 engine, ops eq,notEq,contains,notContains (no in/notIn) | KEEP (document number) | [ ] |
| O2 | manager | :42-51 | select | eq | loaded managers (OrdersListTable.vue:70,74) | yes (counterparty.assignedManagerId may be null) | NOT in list engine: special-cased `managerId` query arg, `value` -> `managerId` (orders-filter.ts:34-35, orders-list.ts:158) -> `visibleOrders(managerId: ID)` single (erp-order/src/api/admin.schema.ts:7) -> `counterparty.assignedManagerId = :filterManagerId` (order-visibility.service.ts:68-72) | DONE picker; engine field `assignedManagerId` (in/notIn, Not specified = no manager assigned); the manager card still pins one manager through the `managerId` argument, which drops the builder condition | [x] |
| O3 | state | :52-62 | select | default (eq,notEq,in,notIn) | static lazy enum | no | `state` :42 select(); in/notIn accepted | DONE picker | [x] |
| O4 | placedBy | :74-85 | select | eq,notEq | managers + `__customer__` sentinel (PLACED_BY_CUSTOMER_VALUE customers.ts:228; OrdersListTable.vue:70-73) | yes (null = customer, orders-filter.ts:35-40) | `placedByAdministratorId` :47 select(); in/notIn accepted; sentinel -> `isNull` | DONE picker; Not specified = placed by the customer | [x] |
| O5 | reservationState | :86-95 | select | default | static lazy enum | no (nullable:false, reservation-custom-fields.ts:30-33) | `reservationState` :48 select() | DONE picker | [x] |
| O6 | date (createdAt) | :27-37 | date | default | - | - | :40 | KEEP | [ ] |
| O7 | total | :63-73 | number | default | - | - | :43-46 | KEEP | [ ] |

Order view chips (orders-list.ts:92-120): `state: {eq}`, `reservationState: {eq}`, `erpStatus: {in}`, `reservationFailureReason: {isNull:false}`, `hasCheckFindings: {eq:true}`; merged via mergeFilters `_and` (orders-list.ts:126-137), server-side only -> KEEP. `/orders?erpStatus=REJECTED` (exchangeLinks.ts:14) is not read by any page (dead link, only `erpStatus` filter in views).

### 1.3 Approvals `/approvals`
Client: approvals/approvalsColumns.ts, api/approvals-list.ts:93-120. Server: approval-workflow/src/approval-request-query.service.ts (bespoke args, NOT the list engine).

| # | key | file:line | type | operators | options | nullable | server + application | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| A1 | type | approvalsColumns.ts:27-31 | select | eq,in | static lazy (REQUEST_TYPE_LABEL) | no | `requestTypes: [String!]` (approval-workflow.plugin.ts:69; service :177-181 `IN`); eq and in both collapse to this list (approvals-list.ts:100); NO exclusion arg | NEEDS-SERVER (add exclude/notIn) | [x] |
| A2 | status | :79-87 | select | eq,in | static lazy | no | `statuses: [String!]` (plugin.ts:68; service :197-201 `IN`; if set wins over `status`, types.ts:19) | NEEDS-SERVER (notIn) | [x] |
| A3 | requestedBy | :52-60 | select | eq | loaded managers | no | `requestedByAdministratorId: String` single (plugin.ts:37; service :182-186; client takes `values[0]`, approvals-list.ts:102) | NEEDS-SERVER (list + exclude). Also overridden to `me` by the `mine` view (approvals-list.ts:128-130) | [x] |
| A4 | createdAt | :64-75 | date | default | - | - | createdFrom/createdTo | KEEP | [ ] |

### 1.4 Proforma invoices `/proforma-invoices` (+ customer card tab, counterpartyId arg proformaInvoicesList.ts:103)
Client: proforma-invoices/proformaInvoicesColumns.ts. Server: acquiring/src/proforma-invoice-list-query.ts (engine, no operator whitelist, so in/notIn accepted).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| PI1 | number | :13-24 | string | text set | typed | no | `number` :25 | KEEP (document number) | [ ] |
| PI2 | customer | :37-47 | string | text set | typed | no | `customer` :30 (shortName), in/notIn accepted, no suggest | DONE picker (reference, customer lookup `counterpartyFilterSuggestions`) | [x] |
| PI3 | order | :48-58 | string | text set | typed | yes | `orderCode` :33-36 | KEEP (document number) | [ ] |
| PI4 | status | :59-70 | select | eq,notEq | static (PROFORMA_INVOICE_STATUS_OPTIONS) | no | `status` DISPLAY_STATUS :21,29 | DONE picker | [x] |
| PI5 | date | :26-35 | date | - | - | - | createdAt | KEEP | [ ] |
| PI6 | amount | :72-82 | number | - | - | - | :28 | KEEP | [ ] |
| PI7 | dueDate | :84-93 | date | - | - | - | :27 | KEEP | [ ] |

### 1.5 Payments `/payments` (+ customer card tab, paymentsList.ts:94)
Client: payments/paymentsColumns.ts. Server: acquiring/src/payment-list-query.ts (engine, unrestricted).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| PM1 | number | :15-26 | string | text set | typed | no | :24 | KEEP | [ ] |
| PM2 | date | :28-37 | date | - | - | - | :25 | KEEP | [ ] |
| PM3 | customer | :39-49 | string | text set | typed | no | `customer` :29, in/notIn ok, no suggest | DONE picker (reference, customer lookup) | [x] |
| PM4 | proformaInvoice | :50-60 | string | text set | typed | yes | `proformaInvoiceNumber` :32-36 | KEEP (document number) | [ ] |
| PM5 | order | :61-71 | string | text set | typed | yes | `orderCode` :37-40 | KEEP | [ ] |
| PM6 | channel | :72-83 | select | eq,notEq | static (PAYMENT_CHANNEL_OPTIONS) | no | `channel` :28 | DONE picker | [x] |
| PM7 | status | :85-96 | select | eq,notEq | static | no | `status` :27 | DONE picker | [x] |
| PM8 | amount | :98-108 | number | - | - | - | :26 | KEEP | [ ] |

### 1.6 Discounts registry `/discounts` (+ customer card tab, discountsList.ts:104)
Client: discounts/discountsColumns.ts, DiscountsListTable.vue:77-108. Server: price-entry/src/discount-registry-list-query.ts (engine, unrestricted; `allowOr:false` :57).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| D1 | number | :15-26 | string | text set | typed | no | :30 | KEEP | [ ] |
| D2 | date | :28-37 | date | - | - | - | :31 | KEEP | [ ] |
| D3 | customer | :39-49 | string | text set | typed | no | `customer` :32 = `customerNamesForSearch` (ALL customer names of the grant joined into one search string, discount-registry.service.ts:117,238) so `in/notIn` would compare against that concatenation | DONE picker; engine array field (`FieldSpec.array`) over the names of the grant customers, Not specified = all customers (label key `nullableAllCustomers`) | [x] |
| D4 | priceType | :58-69 | select | eq,notEq | loaded list `fetchPriceTypeCodes` (DiscountsListTable.vue:77-86) | no (entry.priceTypeCode non-null, discount-registry-entry.entity.ts:38) | `priceType` :33 | DONE picker | [x] |
| D5 | productGroup | :71-81 | string -> select when facets load | text set -> eq,notEq (DiscountsListTable.vue:87-95) | loaded facet values | yes (facetValueCode nullable, entity :44) | `productGroup` :34 | DONE picker | [x] |
| D6 | percent | :83-93 | number | - | - | - | :35 | KEEP | [ ] |
| D7 | validFrom | :94-103 | date | - | - | - | :36 | KEEP | [ ] |
| D8 | validTo | :105-114 | date | - | - | - | :37 | KEEP | [ ] |
| D9 | status | :115-126 | select | eq,notEq | static DISCOUNT_STATUS_OPTIONS | no | `status` REGISTRY_STATUS_SQL :38 | DONE picker | [x] |

`ErpDiscountsList` (view chip + search only, erpDiscountsList.ts:60): no builder filters.

### 1.7 ERP documents `/erp-documents/...` (+ customer card; counterpartyId/orderId pinned erpDocumentsList.ts:75-76)
Client: erp-documents/erpDocumentsColumns.ts. Server: erp-order/src/erp-document-list/erp-document-list-query.ts. Its text fields carry `operators: TEXT` = contains,notContains,eq,notEq (:20, :28-40), so in/notIn is REJECTED ("Unsupported filter operator", engine :107-109).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| E1 | number | :14-27 | string | text set | typed | no | :25 | KEEP | [ ] |
| E2 | date | :29-40 | date | - | - | - | :26 | KEEP | [ ] |
| E3 | customer | :41-52 | string | text set | typed | no | `customer` :28 TEXT whitelist | DONE picker (in/notIn whitelisted, customer lookup) | [x] |
| E4 | order | :54-65 | string | text set | typed | yes | `orderCode` :31-36 | KEEP | [ ] |
| E5 | contract | :78-89 | string | text set | typed | yes | `contract` :39 TEXT | DONE picker (in/notIn, `erpDocumentFilterSuggestions` contract, searchKey, Not specified) | [x] |
| E6 | organization | :91-102 | string | text set | typed | no | `organization` :38 TEXT | DONE picker (in/notIn, `erpDocumentFilterSuggestions` organization, searchKey) | [x] |
| E7 | comment | :104-115 | string | text set | typed | yes | `comment` :40 | KEEP (free text) | [ ] |
| E8 | amount | :117-129 | number | - | - | - | :27 | KEEP | [ ] |

### 1.8 Powers of attorney `/powers-of-attorney` (+ customer card, counterpartyId eq powersOfAttorneyList.ts:67)
Client: erp-documents/powersOfAttorneyColumns.ts. Server: counterparty/src/power-of-attorney-list/power-of-attorney-list-query.ts (whitelists TEXT :20, status only eq,notEq :29; `allowOr:false` :44; maxValues 100 :45).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| W1 | number | :12-26 | string | text set | typed | no | :25 | KEEP | [ ] |
| W2 | holder | :27-39 | string | text set | typed | yes | `holder` :26 TEXT | DONE picker (in/notIn, `powerOfAttorneyFilterSuggestions` holder, key folded on the fly, Not specified) | [x] |
| W3 | validFrom | :40-51 | date | - | - | - | :27 | KEEP | [ ] |
| W4 | validUntil | :52-63 | date | - | - | - | :28 | KEEP | [ ] |
| W5 | status | :64-89 | select | eq,notEq | static (active/expired) | no (STATUS_SQL :22) | `status` :29 operators eq,notEq only | DONE picker (status accepts in/notIn) | [x] |
| W6 | customer | :91-102 | string | text set | typed | no | `customer` :32 TEXT | DONE picker (in/notIn, customer lookup) | [x] |
| W7 | contract | :104-115 | string | text set | typed | yes | `contract` :30 TEXT | DONE picker (in/notIn, `powerOfAttorneyFilterSuggestions` contract, Not specified) | [x] |

### 1.9 Settlements `/settlements` (+ customer card, counterpartyId arg settlementsList.ts:67)
Client: settlements/settlementsColumns.ts, SettlementsListTable.vue:60-95, composables/useSettlementsList.ts:100-135. Server: settlement/src/settlement-list-query.ts (engine, unrestricted).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| S1 | number | settlementsColumns.ts:21-35 | string+suggest | text set | typed (settlementSuggest) | no | :36 `suggest` | KEEP (document number) | [ ] |
| S2 | date | :37-47 | date | - | - | - | :37 | KEEP | [ ] |
| S3 | type | :49-62 (SettlementsListTable.vue:60-77) | string -> select when options load | text set -> eq,notEq | loaded `fetchSettlementTypeCounts` labels (useSettlementsList.ts:103-115) | no (COALESCE TYPE_LABEL_SQL :22) | `typeLabel` :35 | DONE picker | [x] |
| S4 | customer | :64-76 | string+suggest | text set | typed (settlementSuggest('customer'), server SUGGEST_CUSTOMER :39) | no | `customer` :39 | DONE picker | [x] |
| S5 | contract | :78-89 | string | text set | typed | yes (contractId nullable, settlement-document-entry.entity.ts) | `contract` :42, no suggest | DONE picker (`settlementFilterSuggestions` field contract: customer contracts in the caller scope, Not specified) | [x] |
| S6 | organization | :91-102 (select SettlementsListTable.vue:60-77) | string -> select | text set -> eq,notEq | loaded `fetchOrganizations` (useSettlementsList.ts:119-131) | no | `organization` :44 (legalName) | DONE picker | [x] |
| S7 | order | :104-116 | string | text set | typed | yes | `orderCode` :46 | KEEP | [ ] |
| S8 | proformaInvoice | :117-129 | string | text set | typed | yes | :47 | KEEP | [ ] |
| S9 | amount | :131-143 | number | - | - | - | :38 | KEEP | [ ] |

Settlements `documentType` chip/view (settlementsList.ts:62 `documentType: filters.view`) is a single-valued query arg (view chip), KEEP. Dropped-filter notice for restored eq/notEq conditions: SettlementsListTable.vue:80-95.

### 1.10 Bulk operations: counterparty activation `/bulk-operations/counterparty-portal-access`
Client: bulk-operations/activationColumns.ts, api/activationFilter.ts, ActivationQuickFilters.vue, activationQuickFilters.ts. Server: counterparty list engine (same config as 1.1).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| AC1 | shortName | activationColumns.ts:19-30 | string | contains,notContains,eq,notEq | typed | no | `shortName` :48 (+suggest), in/notIn ok | DONE picker | [x] |
| AC2 | inn | :32-42 | string | text+empty | typed | yes | :49 | KEEP | [ ] |
| AC3 | manager | :44-56 | select | eq,notEq | loaded managers | yes | `managerErpId` :52 | DONE picker | [x] |
| AC4 | branch | :57-74 | select | eq,notEq | loaded branches + `unassigned` (:5,68) -> isNull (activationFilter.ts:44-48) | yes | `branchId` :58 | DONE picker | [x] |
| AC5 | officialEmail | :75-85 | string | text+empty | typed | yes | :50 | KEEP (free text) | [ ] |
| AC6 | phone | :95-104 | string | text+empty | typed | yes | :50 | KEEP (free text) | [ ] |
| AC7 | isActive | :106-112 | boolean | - | - | - | :86 | KEEP | [ ] |
| AC8 | quick-filter-branch (bespoke MvSelect) | ActivationQuickFilters.vue:36-47 | single MvSelect over builder `branch eq` | eq only (activationQuickFilters.ts:6-27 reads/writes only `eq`) | loaded + ANY + unassigned | yes | same as AC4 | DONE: in-place multi picker, `in` condition of the builder | [x] |
| AC9 | quick-filter-manager (bespoke MvSelect) | :48-59 | same for `manager eq` | eq only | loaded + ANY | yes | same as AC3 | DONE: in-place multi picker, `in` condition of the builder | [x] |

`readiness` is a view chip (ACTIVATION_VIEWS activationFilter.ts:25-28), KEEP.

### 1.11 Bulk operations history `/bulk-operations/history`
Client: bulk-operations/bulkHistoryColumns.ts; duplicated definition api/bulkHistoryFilter.ts:33-37; mapping bulkHistoryFilter.ts:48-62 (hand-written, "not the generic filter"). Server: bulk-operations/src/bulk-operations.schema.ts:60-67 `BulkBatchFilter {operationType: String, status: String, createdById: String ...}`, applied `b."operationType" = ?` / `b.status = ?` (bulk-batch-list-filter.ts:34-36).

| # | key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| B1 | number | bulkHistoryColumns.ts:13-24 | string | none set | typed | no | `numberPrefix` (digits only) | KEEP | [ ] |
| B2 | date | :25-35 | date | before,after,between | - | - | createdFrom/createdTo | KEEP | [ ] |
| B3 | operation | :36-46 (+bulkHistoryFilter.ts:34) | select | eq | registry list (BulkHistoryTable.vue:33) | no | `operationType` single String (bulk-batch-list-filter.ts:34) | NEEDS-SERVER (list arg) | [x] |
| B4 | result (status) | :64-75 (+bulkHistoryFilter.ts:35) | select | eq | static batchStatusOptions | no | `status` single (bulk-batch-list-filter.ts:35); also set by view chip (bulkHistoryFilter.ts:45-46, condition wins :52) | NEEDS-SERVER (list arg; reconcile with view chip) | [x] |

### 1.12 Exchange health lists (`/settings/inbox-issues`, `/settings/outbound-problems`, consistency reports)
Client: exchange-health/exchangeColumns.ts, api/exchangeListFilters.ts, api/exchangeLinks.ts.
Inbox/outbox server: erp-integration/src/integration-event-list.service.ts:70-86 (Vendure-style StringOperators: eq, notEq, contains, notContains, in, notIn, isNull) fields INBOX_FILTER_FIELDS :35, OUTBOX_FILTER_FIELDS :49; GraphQL StringOperators (api/schema-types-problems.ts:28-35, 77-83). Reports: bespoke single-value options (exchangeListFilters.ts:104-115; consistency.schema.ts:29-37; consistency-report.service.ts:12-16,27).

| # | list/key | file:line | type | operators | options | nullable | server | verdict | done |
|---|---|---|---|---|---|---|---|---|---|
| X1 | inbox `stream` | exchangeColumns.ts:58-62 | string | eq,notEq,contains,notContains | typed | no | `stream` StringOperators, in/notIn ok | DONE picker (`integrationEventFilterSuggestions` over the registered inbox streams) | [x] |
| X2 | inbox `status` | :63-73 | select | eq,notEq | static (3 values) | no | `status` StringOperators, in/notIn ok; the view chip also adds `status eq` via `_and` (exchangeListFilters.ts:52) | DONE picker | [x] |
| X3 | outbox `eventType` | :100-105 | string | text set | typed | no | `eventType` | DONE picker (`integrationEventFilterSuggestions` over the registered outbox event types) | [x] |
| X4 | outbox `status` | :106-113 | select | eq,notEq | static (failed/skipped) | no | `status` | DONE picker | [x] |
| X5 | reports `severity` | :145-152 | select | eq | static (critical/warning) | no | `severity: String` single | NEEDS-SERVER | [x] |
| X6 | reports `type` | :153 | string | eq | typed | no | `type: String` single | NEEDS-SERVER [E4] | [x] |
| X7 | reports `source` | :157 | string | eq | typed | no | `source: String` single | NEEDS-SERVER [E4] | [x] |

Deep links build `stream:eq:<v>` and `eventType:eq:<v>` URLs (exchangeLinks.ts:3-11), used by IntegrationInboundSection.vue:7 and IntegrationOutboundSection.vue:7.

### 1.13 Change journal page `/change-journal` (bespoke form, not the builder)
components/change-journal/ChangeJournalFilters.vue, utils/changeJournalFilter.ts:22-34 (URL keys entityType, actorType, userId, administratorId, from, to). Server `ChangeJournalFilter` single String/ID each (change-journal/src/api/change-journal.schema.ts:29-39), applied `= ?` (change-journal.service.ts:60-69).

| # | key | file:line | UI | server | verdict | done |
|---|---|---|---|---|---|---|
| J1 | entityType | ChangeJournalFilters.vue:32-42 | MvInput + datalist | single `entityType` | NEEDS-SERVER | [x] |
| J2 | actorType | :43-50 | MvSelect (any/…) | single `actorType` | NEEDS-SERVER | [x] |
| J3 | userId | :51-58 | numeric MvInput (typed id) | single `userId` | NEEDS-SERVER | [x] |
| J4 | administratorId | :59-66 | MvSelect managers | single `administratorId` | NEEDS-SERVER | [x] |
| J5 | from | :67-69 | date | occurredAfter | KEEP | [ ] |
| J6 | to | :70-72 | date | occurredBefore | KEEP | [ ] |

### 1.14 Entity change-journal tab (customer card; scoped to one entity)
journal: change-journal/journalTabFilter.ts. Server `changeJournalForEntity(entityType!, entityId!, filter)` (pinned entity) with the same single-value `ChangeJournalFilter`.

| # | key | file:line | type | operators | options | server | verdict | done |
|---|---|---|---|---|---|---|---|---|
| JT1 | summary | journalTabFilter.ts:29-38 | string (search) | none set | typed | `search` | KEEP | [ ] |
| JT2 | occurredAt | :40-49 | date | before,after,between | - | occurredAfter/Before | KEEP | [ ] |
| JT3 | action | :50-60 | select | eq | loaded options.actions | `action` single (change-journal.service.ts:69) | NEEDS-SERVER | [x] |
| JT4 | actor | :62-72 | select | eq | loaded options.actors | `actorType` single (:61) | NEEDS-SERVER | [x] |
| JT5 | administrator | :73-83 | select | eq | loaded options.administrators | `administratorId` single (:63-66) | NEEDS-SERVER | [x] |

### 1.15 Entity history panel (versioning)
history/historyColumns.ts, historyFilter.ts:5-18. Server `EntityVersionListOptions {action, entityName, administratorId, system}` single each (versioning/src/versioning.plugin.ts:32-44; versioning.service.ts:106-118). `changedBy='system'` sentinel -> `system:true` (historyFilter.ts:5,17); that is the "Not specified" analog.

| # | key | file:line | type | operators | server | verdict | done |
|---|---|---|---|---|---|---|---|
| H1 | summary | historyColumns.ts:21-31 | string | - | `search` | KEEP | [ ] |
| H2 | createdAt | :32-41 | date | before,after,between | createdAfter/Before | KEEP | [ ] |
| H3 | action | :42-52 | select | eq | `action` single :111-113 | NEEDS-SERVER | [x] |
| H4 | entityName | :54-63 | select | eq | `entityName` single :106-110 (history is per-entity object graph) | NEEDS-SERVER | [x] |
| H5 | changedBy | :65-75 | select | eq | `administratorId` single or `system` bool (mutually exclusive) :114-119 | NEEDS-SERVER [E1] | [x] |

### 1.16 Customer card: portal users tab (client-side filtering)
customers/portalUsersColumns.ts; filtering in memory utils/portalUsersList.ts:20-39 (`matchesSelect` knows only eq/notEq). Small set per customer, no server call.

| # | key | file:line | type | operators | options | verdict | done |
|---|---|---|---|---|---|---|---|
| PU1 | name | portalUsersColumns.ts:22-32 | string | default | typed (search covers name/email) | KEEP | [ ] |
| PU2 | createdAt | :34-44 | date | before,after,between | - | KEEP | [ ] |
| PU3 | portalRole | :45-56 | select | eq,notEq | `options.roles` loaded | DONE picker | [x] |
| PU4 | status | :57-67 | select | eq,notEq | options.statuses (active/deactivated) | DONE picker | [x] |

### 1.17 Header-column filters (MvColumnFilter widgets, not the builder)
These render `filterConfig` select/status widgets in the column header (MvColumnFilterSelect/MvColumnFilterStatus).

| # | page | key | file:line | widget | server | verdict | done |
|---|---|---|---|---|---|---|---|
| T1 | Team `/team` | name | TeamDirectoryTable.vue:55-62 | text | `search` | KEEP | [ ] |
| T2 | Team | department | :63-73 | select (single) | `TeamDirectoryFilter.departmentId: String` (access-control/src/team-directory.schema.ts:8-13), `= :departmentId` (team-directory.service.ts:112) | NEEDS-SERVER | [x] |
| T3 | Team | branch | :80-90 | select | `branchId` single (:113) | NEEDS-SERVER | [x] |
| T4 | Team | roles | :92-101 | select | `roleCode` single (:114-119) | NEEDS-SERVER | [x] |
| T5 | Team | status | :108-120 (+chips TeamPage.vue:162) | status (single, default 'active', api/team.ts:42-47) | `status: TeamDirectoryStatus` enum single (schema :12; service :83) | NEEDS-SERVER | [x] stays the All/Active/Unassigned/Inactive view chips with counts (tab-like views, pinned `statuses`) |
| U1 | Users `/settings/users` | email | UsersDataTable.vue:65 | text | `emailAddress contains` | KEEP | [ ] |
| U2 | Users | status | :85-103 (+chips UsersPage.vue:289) | status single | `portalUsers(status:'active'|'inactive')` (access-control.resolver.ts:295-301) | NEEDS-SERVER | [x] |
| PE1 | Pending ERP users | name | PendingErpUsersDataTable.vue:41 | text | `fullName contains` | KEEP | [ ] |
| PE2 | Pending ERP users | position | :57-66, :90-102 | select single | `positionErpId` StringOperators (access-control.schema.ts:121-126, Vendure list, in supported); client sends `eq` (UsersPage.vue:126-129) | DONE picker | [x] |
| G1 | Visibility grants | grantee | VisibilityGrantsDataTable.vue:52 | text | search | KEEP | [ ] |
| G2 | Visibility grants | status | :73-88 | status single | `visibilityGrants(status: String)` (counterparty/src/visibility/visibility.schema.ts:75; visibility-grant-query.service.ts:64-71 branches per value) | NEEDS-SERVER | [x] |
| N1 | Notifications `/notifications` | title | NotificationsDataTable.vue:54 | text | search | KEEP | [ ] |
| N2 | Notifications | status | :64-77 (+chips NotificationsPage.vue:183) | status single | `NotificationListOptions.status: NotificationStatus` single (notification/src/api/admin.schema.ts:14-15) | NEEDS-SERVER | [ ] |
| DC1 | Customer documents tab | number | CustomerDocumentsDataTable.vue:64 | text | `search` ILIKE | KEEP | [ ] |
| DC2 | Customer documents tab | type | :74-86 (+:105-125 live options) | status, `multiple:true` | `types: [String!]` list (documents/src/api/admin.schema.ts:28; documents.service.ts:111-113); no exclusion | CONVERT (UI only; "is not one of" would need server) | [ ] |
| DC3 | Customer documents tab | status | :87-99 | status single | `status: String` (admin.schema.ts:32; documents.service.ts:116-118) | NEEDS-SERVER | [x] |
| TX1-8 | text-only header search (KEEP, 8) | customerTeamColumns.ts:35, customerContractsColumns.ts:14, DepartmentBranchTable.vue:35, CategoryVisibilityCurationTable.vue:64, WarehouseCurationTable.vue:49, OrganizationsTable.vue:38, UnsortedCounterpartiesTable.vue:35, PriceTypeGapsTable.vue:40 | text | search | KEEP (free text by nature) | [ ] |

### 1.18 Analytics reports (builder, already multi, UI-only gap)
Phase 1 (done): analytics reports use the picker: entity columns are in/notIn lookups, `orderStatus`/`shipmentScheme` are nullable local pickers with the order count as a muted hint. Server list `OrderAnalyticsEntityFilter {kind, values, exclude}` (conditionsToValueFilters :38-51). Both already multi in/notIn + Not specified, but render through static MvMultiSelect (no typeahead/top-10).

| # | key | file:line | verdict | done |
|---|---|---|---|---|
| AN1 | orderStatus | orderAnalyticsValueFilter.ts:24-35 | CONVERT (UI picker only) | [x] |
| AN2 | shipmentScheme | same | CONVERT (UI picker only) | [x] |

### 1.19 Chips / views / non-filter selects (checked, all KEEP)
- View chips (single-choice tabs mapping to fixed server filters): orders (orders-list.ts:92-120), customers (portalState eq, customersList.ts:76-80), approvals views (approvals-list.ts:14-33), exchange views (exchangeListFilters.ts:52,64,104), activation readiness, bulk history status view (bulkHistoryFilter.ts:45-46), settlements type chip, proforma/payments/discounts/ERP-discount lists, notifications, users, team, documents. Components: MvFilterChips in ProformaInvoicesList.vue:77, PaymentsList.vue:69, OrdersList.vue:90, CustomersList.vue:143, ApprovalsList.vue:61, DiscountsList.vue:68, ErpDiscountsList.vue:67, SettlementsList.vue:97, ExchangeListTable.vue:173, BulkHistoryTable.vue:183, CounterpartyActivationDataTable.vue:209, DiscountsWorkspace.vue:39, CustomerContractsTab.vue:154, CustomerTeamDataTable.vue:133, ManagerLostPanel.vue:34, DashboardPage.vue:177, NotificationsPage.vue:183, TeamPage.vue:162, UsersPage.vue:289,315 -> KEEP (not entity filters; the CustomerTeam role chip `role` (CustomerTeamDataTable.vue:133-136) is a single-role tab, KEEP).
- Edit forms using MvSelect/MvMultiSelect (assign manager, branch settings, grants, check policies, order delivery/contract, DiscountGrantForm, ManagerReassignParametersStep.vue:33, CustomerChangeManager.vue:45, DecisionActions.vue:89, etc.) are mutation inputs, not filters.
- Analytics `granularity`/`dimension` MvSelect (SalesAnalyticsReport.vue:129-133, OrderAnalyticsReport.vue:168-172) are report settings, not filters.
- Pinned arg filters on embedded lists (not user filters): `customerId`, `managerId`, `counterpartyId`, `orderId` (see section 3).

## 2. Counts per verdict
Rows counted: every table row above, with the 8 text-only header searches as 8 KEEP.

- CONVERT: 29 (C2,C3,C5,C6; O3,O4,O5; PI4; PM6,PM7; D4,D5,D9; S3,S4,S6; AC1,AC3,AC4,AC8,AC9; X2,X4; PU3,PU4; PE2; DC2; AN1,AN2)
- D3 plan (EXPLAIN on prod, read-only): one primary-key lookup on the counterparty table per grant id per registry row, no seq scan; the registry was empty on prod, so no load number exists yet.
- NEEDS-SERVER: 41 (C4; O2; A1-A3; PI2; PM3; D3; E3,E5,E6; W2,W5,W6,W7; S5; B3,B4; X1,X3,X5,X6,X7; J1-J4; JT3-JT5; H3-H5; T2-T5; U2; G2; N2; DC3)
- KEEP-AS-IS: 66 (numbers, dates, booleans, document numbers, free text, view chips excluded from the count)
- Total filter definitions: 136

## 3. Truly single-valued candidates (evidence)

1. Pinned entity on embedded lists (the column is hidden or a separate arg): `counterpartyId` arg of settlements/proformas/payments/discounts (settlementsList.ts:53,67; proformaInvoicesList.ts:89,103; paymentsList.ts:80,94; discountsList.ts:93,104), `counterpartyId`/`orderId` eq in ERP docs (erpDocumentsList.ts:75-76) and PoA (powersOfAttorneyList.ts:67), orders `customerId` (OrdersList.vue:20, order-visibility.service.ts:73-75). Settlements: fixed counterparty wins over URL and is never written to it (useSettlementsList.ts:49-53). Customer column is hidden when pinned (OrdersListTable.vue:63-66, SettlementsListTable.vue:48-49).
2. Manager card tabs pin ONE manager: `fixed-filter assignedManagerId eq` (ManagerCardPage.vue:74-78 -> counterparty `assignedManagerId` :53-57) and `OrdersList :manager-id` (ManagerCardPage.vue:80-84; orders-list.ts:158 `preset.managerId ?? query.managerId`, so the preset overrides the builder `manager` condition; column hidden via showManagerColumn OrdersList.vue:33).
3. Approvals `mine` view forces `requestedByAdministratorId = me` over the builder value (approvals-list.ts:128-130); it is a scope, stays single (A3's builder filter must not collide with it).
4. Entity-scoped history/journal: `changeJournalForEntity(entityType!, entityId!)` and `entityVersions(entityName!, entityId!)` (changeJournal.graphql, history.graphql:12-13) take exactly one entity; only their secondary filters (JT3-5, H3-5) are candidates.
5. View/type chips that map to one server arg: settlements `documentType` (settlementsList.ts:62), bulk history `status` view (bulkHistoryFilter.ts:45-46), exchange `status eq view` (exchangeListFilters.ts:52,64), reports `status` (exchangeListFilters.ts:107), customers `portalState eq view` (customersList.ts:79), orders views (orders-list.ts:92-120).
6. Single-entity mutation targets (not filters, must stay single): change manager (CustomerChangeManager.vue:45), reassign target (ManagerReassignParametersStep.vue:33), grants grantee/manager (VisibilityGrantModal.vue:55-58), bulk batch id.
7. Where it is a genuine single choice by nature: Team `status` default `active` (api/team.ts:47) behaves as a tab (keep chip; the column filter can still become multi), Users/Grants/Notifications status chips are tabs; the "my requests" scope.
8. Sentinel values that exist only because select is single and must be redesigned with multi: `unassigned` (customersFilter.ts:19, activationFilter.ts:44-48), `__customer__` (orders-filter.ts:35-40), `system` (historyFilter.ts:5,17), NOT_SPECIFIED_TOKEN `<not-specified>` (orderAnalyticsValueFilter.ts:13-15). Today each maps `eq` -> `isNull:true`, `notEq` -> `isNull:false`; with multi lists they must combine with other values (in OR null) -> needs E1.

## 4. Risks for saved views / URL query sync / e2e specs

Saved views and URL:
- Every list persists conditions in `?filters=` (ordersListUrl.ts:36-60, customersListUrl.ts:42-60, activation/exchange/useCardTabList.ts:53-68, useExchangeList.ts:63,129) and in server-stored saved views (tableViewState.ts:20-60 -> sanitizeConditions per list). Changing select columns from `eq/notEq` single to `in/notIn` array makes old `col:eq:v` / `col:notEq:v` links and stored views be DROPPED silently (filterQuery.ts:39-44), no migration exists. Needs a one-shot rewrite in sanitize (eq -> in [v], notEq -> notIn [v]) or an explicit migration (project rule: dev DBs only, no compat shims, so a plain data migration of saved views is acceptable).
- Existing deep links: exchangeLinks.ts:3-11 (`stream:eq`, `eventType:eq`), e2e URL `filters=innStatus:eq:duplicate|missing` (counterparty-inn.spec.ts:38,44), `filters=branch...` (bulk-operations-wizard.spec.ts:102-107), `/change-journal?entityType=TradingPoint` (change-journal.spec.ts:63), `?erpStatus=REJECTED` (dead).
- "Dropped filter" notices rely on eq/notEq-only check: DiscountsListTable.vue:97-109, SettlementsListTable.vue:80-95 (useDroppedFilterNotice.ts) must change with the operator set.
- The `unassigned`/`__customer__`/`system` sentinel mapping is `eq`/`notEq` specific (customersFilter.ts:20, activationFilter.ts:47, orders-filter.ts:40).
- Typed-first columns (`group`, `customer`, `contract`, `stream`, ...) restore text-operator conditions (contains/eq) that would no longer be valid on a reference column; reference columns only offer contains,in,notIn,inGroup,notInGroup (filterOperators.ts:18).
- Reference lookups need >=2 chars (useSuggestions.ts:8) and persist picked names, not ids (manager names are ids today, so a reference column for manager must resolve id<->label or keep select-with-multi).
- Server caps: counterparty and PoA lists reject >100 values (limits :101/:45) and >20 conditions.
- Client-side filtering (portal users, utils/portalUsersList.ts:20-27) needs its own in/notIn.

E2E specs / unit tests touching eq/notEq or the single select:
- packages/e2e/manager/customers/customers-portal-state.spec.ts:61-76 (operator `eq` + native `selectOption` on `filter-value` for portalState).
- packages/e2e/manager/customers/customers-list-filters.spec.ts:55-72 (manager select via `mv-search-select__trigger[data-testid="filter-value"]`, search-select-option/-input/-empty, #377) and :58 clicks `filter-column-manager`; :42-44 uses `filter-operator` selectOption('gt') (number, unaffected).
- packages/e2e/manager/customers/counterparty-inn.spec.ts:38,44 (URL `innStatus:eq:duplicate|missing`).
- packages/e2e/manager/bulk-operations/bulk-operations-wizard.spec.ts:57 (no `.p-datatable-filter`), :61-63 (inn contains), :98-110 (`quick-filter-branch`, `quick-filter-reset`, URL `filters=branch`).
- packages/e2e/manager/team/team-directory.spec.ts:81-100 (department header select via `.p-datatable-filter button`, `.mv-column-filter-select__trigger/__option`).
- packages/e2e/manager/orders/orders-list.spec.ts:167-169 (`code` with `selectOption('eq')`, document number, unaffected), :196-205 (total).
- packages/e2e/manager/orders/orders-pagination.spec.ts:45 and fixtures/visibility/ids.ts:94 use GraphQL `state: {notEq: "Cancelled"}` directly against the server (server contract; fine as long as the engine keeps `notEq`).
- analytics specs (orders-report.spec.ts:10-20, sales-report.spec.ts:12-22) use `filter-column-*` + typed text on reference columns: unaffected, but `filter-panel` locator `input` fill assumes ONE input.
- Not in e2e but affected unit tests: manager/src/__tests__/unit/{customersPortalState,customersList,ordersListQuery,ordersListState,ordersViewCounts,paymentsList,discountsList,settlementsList,proformaInvoicesList,erpDocumentsList,powersOfAttorneyList,activationTable,activationQuickFilters,portalUsersList,journalTabFilter,historyFilter,bulkHistoryFilter,exchangeListFilters,approvalsListQuery,customersReferenceFilter}.test.ts; ui-kit/src/__tests__/unit/{filterBuilder,filterOperatorLabels,searchSelect,useSuggestions}.test.ts (filterBuilder.test.ts:35 has `owner` select `['eq']`; operator lists asserted at :56-64).
- Test ids that disappear/change when the single MvSelect (`filter-value` native select / search-select) becomes a multi picker: `filter-value`, `search-select-*`, `quick-filter-branch|manager`.

## 5. Server-side changes needed

Shared engine (`packages/shared/src/list-filter-engine.ts`):
- E1. "Not specified" with multi values: add a way to say `in (...) OR IS NULL` on one field (e.g. null/empty-token member in `in`, or `inOrNull`), because AND of `in` + `isNull` is empty and `_or` is off for counterparty (counterparty-list-query.ts:100), PoA (:44), discount registry (:57). `notIn` on string already includes NULL (engine :133-134) but `id` kind `notIn` excludes NULL (:144-145): align or document. Today the client fakes this via sentinels (`unassigned`, `__customer__`).
- E2. Suggest: "first 10 on open, search" needs a suggest endpoint that accepts an empty prefix (client min 2 chars useSuggestions.ts:8; check server suggest in counterparty/settlement suggest services) and `FieldSpec.suggest` (engine :30-32) on every entity field that becomes a picker. Today only counterparty `shortName`, `inn` (counterparty-list-query.ts:48-49) and settlement `number`, `customer` (settlement-list-query.ts:36,39) have it.
- E3. Operator whitelists: drop `TEXT` whitelists to include `in`/`notIn` for ERP docs (erp-document-list-query.ts:20, fields :28,:38,:39), PoA (:20 fields :26,:30,:32; `status` :29 add in/notIn).
- E4. Suggest specs (see E2) for: customer in proformas (:30), payments (:29), discount registry (replace `customerNamesForSearch` :32 by a per-customer filter), ERP docs, PoA; contract (settlements :42, ERP docs :39, PoA :30); organization (ERP docs :38); holder (PoA :26); counterparty `erpGroupLabel` (:63); exchange `stream`/`eventType` (integration-event-list.service.ts:35,49).

Bespoke resolvers/args (single -> list, with exclusion where wanted):
- erp-order `visibleOrders(managerId: ID)` (admin.schema.ts:7; order-visibility.service.ts:68-72), or add an `assignedManagerId` engine field.
- approval-workflow: done in part A (lists with exclusion; `requestedByMe` pins the `mine` view).
- bulk-operations `BulkBatchFilter.operationType/status` (schema :60-67; bulk-batch-list-filter.ts:34-36).
- versioning `EntityVersionListOptions.action/entityName/administratorId/system` (versioning.plugin.ts:32-44; service :106-119).
- change-journal `ChangeJournalFilter.entityType/actorType/userId/administratorId/action` (schema :29-39; service :60-69).
- erp-integration consistency reports `source/type/severity/entityType` (consistency.schema.ts:29-37; service FILTER_COLUMNS :27). Inbox/outbox lists already accept in/notIn (integration-event-list.service.ts:82-84).
- access-control: `TeamDirectoryFilter` (team-directory.schema.ts:8-13; service :83,:111-119), `portalUsers(status)` (access-control.resolver.ts:295-301).
- counterparty visibility grants `status` (visibility.schema.ts:75; visibility-grant-query.service.ts:64-71).
- notification `NotificationListOptions.status` (admin.schema.ts:14-15).
- documents `DocumentListOptions.status` (admin.schema.ts:32; documents.service.ts:116-118); `types` is already a list.
- Already multi-capable (no server change): counterparty list fields (managerErpId, branchId, innStatus, portalState, shortName), order list `select()` fields, proforma/payment/discount/settlement list string fields, ErpUser list (Vendure StringOperators).

Client/ui-kit changes implied (not server): make `select`/`string` entity types render the typeahead multi picker with `in/notIn` labels "is one of / is not one of" (filterOperators.ts:18-23,55-65; MvFilterEditor.vue:108-114,169-183); static options become local-filter pickers showing first 10 on open; rewrite sentinel mappings; update saved-view/URL sanitization; update the quick selects in ActivationQuickFilters.vue; client-side portal-user filter.


Status of the shared and plugin changes above (#416 part B): E1 (null/empty member) is in the engine; E3 whitelists now take in/notIn for ERP documents and powers of attorney; E4 suggests exist for contract and organization (ERP documents), holder and contract (powers of attorney), contract (settlements), stream and event type (exchange, from the code registries), the customer lookup is the counterparty one. The engine also has `FieldSpec.array` for fields that hold several values per row (discount registry customers), and `FilterColumn.nullableLabelKey` renames the null member where it is not "Not specified" (orders placed by the customer, discounts for all customers). The orders manager is the list field `assignedManagerId`; the `managerId` argument stays only for the pinned manager card.
