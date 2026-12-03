---
name: entity-filters
description: Mandatory before adding or changing any manager-portal filter whose value is an entity (customer, customer group, customer manager, administrator, branch, department, sales channel, organization, trading point, product, manufacturer, order status). The source of every entity filter is declared once in the registry; a call site never passes its own list or suggest.
---

# Entity-valued filters

Filter by manager is only like this and no other way; filter by group only like this. The registry
`packages/manager/src/api/entityFilterRegistry.ts` declares for each entity its ONE canonical data source,
server field, operators and ru/en label. `entityFilter(entity, opts)` (table columns) and `entityColumn(entity, opts)`
(builder columns) in `api/entityFilters.ts` read it. A call site may pass only `serverField` (the list's own name of
the field), `nullable: false`, `nullableLabelKey`, and, for `orderStatus` only, its fixed `options`.

**Never pass your own list, lookup or suggest. Add the entity to the registry instead.**

## Registry

| Entity | Source | Server field | Operators |
| --- | --- | --- | --- |
| `customer` | lookup `customerSuggest('shortName')` + group lookup | `shortName` | in, notIn, inGroup, notInGroup |
| `customerGroup` | lookup `customerGroupSuggest()` (hierarchy path and subtree count, tokens `id:path`) | `shortName` (group operators) | inGroup, notInGroup |
| `customerManager` | `useCustomerManagerFilterOptions` (managers the counterparties really have, query `counterpartyManagerOptions`, by ERP id) | `managerErpId` | in, notIn |
| `administrator` | `useManagerFilterOptions` (portal staff, by administrator id) | `administratorId` | in, notIn |
| `branch` | `useBranchFilterOptions` | `branchId` | in, notIn |
| `department` | `useDepartmentFilterOptions` (ERP id) | `departmentErpId` | in, notIn |
| `salesChannel` | `useSalesChannelFilterOptions` | `channelId` | in, notIn |
| `territoryHead`, `territoryAssignee` | `useTerritoryFilterPeople` (only persons of the territories the caller sees) | `headId`, `assigneeId` | in, notIn |
| `organization` | `useOrganizationFilterOptions` (by id) | `organizationId` | in, notIn |
| `organizationByName` | `useOrganizationNameFilterOptions` (lists that store the legal name) | `organization` | in, notIn |
| `tradingPoint` | lookup `tradingPointSuggest()` (tokens `id:name`) | `tradingPointId` | in, notIn |
| `product`, `manufacturer`, `warehouse` | analytics reports only, through `report: { lookup, groupsLookup }` | own | in, notIn (+ groups for product, manufacturer) |
| `orderStatus` | enum: the list passes its fixed `options` | `state` | in, notIn |

**Which key for which person** (a territory is `territoryHead` / `territoryAssignee`): "the manager of the counterparty" (the person responsible for the customer in the ERP) is `customerManager`, by ERP id; "the person who placed, owns the record" (a portal user) is `administrator`, by administrator id.

`customerManager` is ONLY the counterparty's ERP manager. Portal staff (visibility grantee,
order placedBy and assigned manager, approval requester, change author) is `administrator`.

## Option lists

Option-list entities render empty until filled: every table that builds such columns wraps them in
`withEntityOptions(columns)` (table columns) or `withEntityColumnOptions(columns)` (builder columns), inside the
`computed` that builds them, never at module level. The guard test fails when a table forgets it.

## Groups

A counterparty group is the whole subtree of the group hierarchy, never only direct members (skill
`counterparty-groups`). A group filter is `customerGroup`: a hierarchical picker with the ancestor path and counts,
sent as the group operators of the `shortName` field, exactly like the customer "in group" operators. Never a flat
label list or a text field.

## Add a new entity

1. Add the key to `EntityKey` and an entry to `ENTITY_FILTERS` (source, canonical server field, column field names,
   nullability, groups).
2. If the source is a shared option list, add a `sharedFilterOptions` composable; if a typeahead, add its suggest.
3. Add `entityFilter_<key>` to both `i18n/ru/ui.ts` and `i18n/en/ui.ts`.
4. Extend the table in `__tests__/unit/entityFilters.test.ts`; `entityFilterGuard.test.ts` already checks the
   completeness, the server field uniqueness and that no call site brings its own source.
5. Only the analytics report adapter may pass `report`; it resolves typed names inside the viewer's scope.
