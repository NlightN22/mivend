# Access control architecture

Principles, patterns, and testing requirements for authorization in mivend: Vendure RBAC,
row-level data ownership, field-level redaction, and the approval gates used by the
manager portal (`packages/manager/`) and any Admin API surface.

This document is the source of truth for **how access checks are implemented in code**.
`docs/ai/manager-portal-concept.md` (local, gitignored) is the source of truth for **which
roles/personas exist and what they can see** — this file does not duplicate that matrix, only
the architecture that implements it.

---

## The five layers

Every access check belongs to exactly one of these layers. Do not blend layers — each has one
job and one place in the codebase.

| #   | Layer                 | Question it answers                                                                        | Where it lives                                                          |
| --- | --------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 1   | Auth/session          | Who is making this request?                                                                | Vendure `AuthGuard` (built-in, no custom code)                          |
| 2   | RBAC (`Permission`)   | Can this role perform this action at all?                                                  | `@Allow()` on resolvers                                                 |
| 3   | Scope                 | Which records can this role see, out of the ones layer 2 allowed?                          | `AccessScopeService` + service-layer query filtering                    |
| 4   | Field-level redaction | Which fields of an allowed record can this role see?                                       | `requiresPermission` on customFields, or a dedicated protected resolver |
| 5   | Approval gate         | Is this specific mutation allowed to apply directly, or must it go through approval first? | A `manager` check per business rule (e.g. `manager.price-adjustment-floor`), consequence from its policy |

A resolver only ever touches layer 2. A service only ever touches layer 3. Nothing outside the
gate service touches layer 5. If you find yourself writing role-name `if`/`switch` logic inside
a resolver or inside a domain service unrelated to `AccessScopeService`, that logic is in the
wrong layer — move it.

---

## Sign-in through an external provider (#338)

Staff can sign in through an OpenID Connect provider (setup: `docs/deployment.md`). Only the identity check is external;
everything after it is ours.

- **Validation.** `state` and `nonce` are random, single use (the state is stored as a hash and claimed by one atomic
  update, so a replayed or concurrent second callback gets nothing) and expire after 10 minutes. The ID token must have a
  valid signature from the provider key set, `iss`, `aud`, `exp` and the request's `nonce`. The code exchange sends the PKCE
  verifier.
- **Browser binding.** The portal keeps the `state` in `localStorage` (per browser, valid 10 minutes, one entry per started sign-in) before
  redirecting and the callback page refuses a different, expired or missing one. Per browser rather than per tab, so a
  provider link opened in a new tab (e-mail verification) still completes. A link opened in another browser (a mail client's built-in viewer) has no binding and is refused; a second attempt in the original browser works. So a callback link made elsewhere cannot sign this browser in (login CSRF). A token claim
  with `email_verified: false` is refused. The provider is called outside any database transaction.
- **Accepted risk: pending cap.** `startOidcSignIn` is public and at most 500 unexpired requests may be pending, so one
  unauthenticated caller can block OIDC sign-in for up to 10 minutes (local sign-in is unaffected). The count and the insert
  are not atomic, so the cap can overshoot slightly. An IP throttle may follow later.
- **Linking.** A first sign-in matches an active (not soft-deleted) Administrator by e-mail, case-insensitive, and the e-mail
  claim must be present. Exactly one match stores the provider `sub` in an `ExternalAuthenticationMethod` (strategy `oidc`,
  `externalIdentifier` = `sub`). Every later sign-in matches by `sub` only, so a changed e-mail neither blocks nor
  hijacks. The e-mail is trusted without `email_verified` because the provider does not let users edit it. The read and the
  write run under the advisory lock `oidc-link`; partial unique indexes allow one `sub` per administrator and one
  administrator per `sub`.
- **Refusals.** No match, several matches, a missing e-mail, a `sub` linked to another account, a second `sub` for an already
  linked administrator, a deactivated administrator (by e-mail or by `sub`), the superadmin, a replayed state, a bad token:
  all answered like a wrong password, without a hint; the reason goes to the server log only.
- **No auto-provisioning.** Administrators are created by a person (#119 model); the provider never creates one.
- **Our controls stay.** A failed link counts towards the sign-in throttle (scope `oidc`, subject `sub`); the session cap,
  daily reset and deactivation work as for any session.
- **Accepted risk: the second factor is delegated to the provider.** A sign-in through the provider never asks for our
  TOTP, whatever `TWO_FACTOR_REQUIRED` says and even when the administrator has a factor enrolled; the provider decides
  its own factors, so its factor policy is the only barrier on this path. Local password sign-in is unchanged and keeps the
  mandatory second step, so removing the local password path is a separate decision. No session gate exists after
  sign-in, so nothing else needs skipping; the security settings screen may still show the local factor as not set up.
- **Scope: the manager portal only.** The button and callback page exist only there. The strategy is registered on the
  Admin API only (the Vendure Dashboard has no button; it shares that API, so a hand-made call could use it, with the same
  checks), never on the Shop API; customers never use it.
- **Local password sign-in stays** for everyone.

## Session policy (#335)

Layer 1 (who is making the request) is bounded in time and in number, for every account type:

- **Daily reset.** With `SESSION_DAILY_RESET_ENABLED=true` the `session-daily-reset` scheduled task ends every
  customer and staff session created before the latest `SESSION_DAILY_RESET_HOUR`:00 in the process
  time zone (`TZ`; default hour 3; production containers get `TZ` from the deployment env, equal to the host zone). The cut-off
  instant is derived from `TZ` on each run (`lastDailyInstant` in `packages/shared`, DST-correct), so the task is stateless and idempotent: a missed run is caught up by the next one, and a session
  created after the instant is never touched. "Remember me" cannot outlive it, because the server-side session is ended.
- **Concurrent sessions.** At most `SESSION_MAX_ACTIVE_CUSTOMER` (default 2: a PC and a phone) per customer and
  `SESSION_MAX_ACTIVE_STAFF` (default 3: portal and Dashboard on a workstation plus a second device) per administrator.
  A sign-in beyond the cap ends the oldest session; the newest, the one being created, is never ended. Enforcement runs
  under a per-user advisory lock, so parallel sign-ins cannot leave more than the cap.
- **Excluded from both rules, deliberately:** acting-as-customer sessions (they live and end by the acting rules, see
  the acting-session plugin) and API-key sessions (`authenticationStrategy = 'api-key'`, their own key lifetime).
  Anonymous cart sessions are not authenticated sessions and are untouched.
- **After an end** the token is invalid, so the next request is simply unauthenticated: the same path as an expired
  session (the portals' route guards send the user to the sign-in page). Another server process may still accept the
  token until its in-memory session cache entry expires (`sessionCacheTTL`, 300 s).
- **New-device e-mail.** Each sign-in is matched against `known_device` (per user, a hash of a random id cookie that
  the API sets on the first request of a browser; without a request, a hash of browser family and OS). An unseen
  device sends the `new-device-sign-in` e-mail (ru and en) to the account owner; the first device ever seen for an
  account is registered silently. The user can turn it off (`setNewDeviceEmail`; storefront notification settings,
  manager portal security page). There is no IP-based suspicion or blocking. Bounds: at most 50 devices per account
  (oldest dropped), rows unseen for `SESSION_KNOWN_DEVICE_RETENTION_DAYS` or belonging to deleted users are removed by
  the `known-device-cleanup` task (no foreign key, a soft link by user id), and a new device is not mailed when
  another device of the same account was first seen within the last hour.
- **Time zones.** `session.createdAt` is written by the database default (database session zone), `expires` by Node
  (Node zone), both as `timestamp` without zone. The reset therefore compares `createdAt` as `$1::timestamptz`, and the
  cap compares `expires` with a Node-side Date like the writer, so neither depends on Node and the database sharing a
  zone; the reset integration test runs with Node in `Europe/Berlin` and the database in UTC.
- **Deactivation.** Customer portal deactivation and administrator deactivation both go through Vendure's
  `softDelete`, which deletes every session of the user (acting ones included); a tripwire test pins that chain.

## Layer 2: `Permission` — action only, never scope

**Rule: a `Permission` name encodes _what_ a role can do, never _which records_.**

Wrong — scope encoded in the permission name, causes combinatorial explosion as new scope
dimensions appear (region, branch, product line, ...):

```typescript
ReadOwnCounterparties;
ReadDepartmentCounterparties;
ReadAllCounterparties;
ReadOwnOrders;
ReadDepartmentOrders;
```

Right — one permission per action, scope resolved separately (layer 3):

```typescript
export const CustomPermission = {
  ReadCounterparty: new PermissionDefinition({
    name: 'ReadCounterparty',
    description: 'Read counterparty records (scope resolved separately, see AccessScopeService)',
  }),
  ReadOrder: new PermissionDefinition({ ... }),
  AdjustPriceWithinLimit: new PermissionDefinition({ ... }),
  RequestPriceAdjustmentApproval: new PermissionDefinition({ ... }),
} as const;
```

Register once, in the plugin that owns the resource:

```typescript
// vendure-config.ts
authOptions: {
  customPermissions: Object.values(CustomPermission),
}
```

Resolvers use `@Allow()` for the coarse check only:

```typescript
@Query()
@Allow(CustomPermission.ReadCounterparty.Permission)
counterparties(@Ctx() ctx: RequestContext, @Args() args: ListArgs) {
  return this.counterpartyService.findVisible(ctx, args);
}
```

The resolver does not know or care whether the caller sees `own`/`department`/`all` — that is
resolved entirely inside the service via layer 3.

---

### Read vs. write permissions on operational tooling

Health views are read-only (`ManageErpIntegration`); any action that changes integration state is a
separate permission so viewing a page never implies being able to act on it. `RecoverIntegrationEvents`
gates requeueing failed and rebuilding skipped outbound events (issue #200); it is granted explicitly
to a role, nothing inherits it from `ManageErpIntegration`.

`ReadExchangeHealth` (#409) is the read-only right for the exchange health views in the manager portal under System
settings (Data drift reports, ERP reconciliation, Inbox issues, Integration health, Outbound problems). The reads
behind them accept it or `ManageErpIntegration`: `consistencyReports`, `consistencySources`, `exchangeHealth`,
`integrationStreamHealth`, `integrationOutboxHealth`, `variantUnitHealth`, `variantOrganizationHealth`,
`rejectedOrderCount`, `kafkaConsumerLag`, `openErpReconciliationIssues`, `integrationInboxIssues`,
`integrationOutboxProblems`. Every mutation (replay, dismiss, requeue, rebuild, run or resolve reconciliation) stays on
`ManageErpIntegration` or `RecoverIntegrationEvents`; the manager pages offer no action. `portal-admin` holds it by
default (delivered to existing environments by the 1.1.52 release grant); no new role. Pinned by
`exchange-health-read-gating.test.ts` and the `erp-integration/exchange-health-read` access test.

### Settlement documents (#320)

`visibleSettlementDocuments`, `visibleSettlementTypeCounts` and `settlementDocumentTypes` need `ReadSettlementDocument`, granted to every
default role (operator, manager, department-head, general-director, security-officer, portal-admin). It is a
separate permission from `ReadCounterpartyCredit` (the documents are shown to anyone within the counterparty
scope). The owner decided that managers, operators and department heads read settlement documents within their
access scope (#320 discussion, 2026-11-08). On 2026-11-12 the owner also decided that every role that sees a
counterparty sees its balance, turnover, credit limit and overdue figures: `ReadCounterpartyCredit` is granted to
every default role, and the counterparty scope is the only restriction. The rows are limited to the counterparties the caller sees (`CounterpartyService.visibleErpIdsSql`),
applied before any client filter, search or counterparty argument. The grant lives in `default-roles.ts`
(the initial state of a new environment; an existing role is changed in the Admin UI, and new rights reach it through the additive step below).
The last order date follows the same rule (#344): `Counterparty.lastOrderAt` and its list filter/sort are the latest placed order over all orders of the counterparty, not limited to the orders the caller may see, and need no permission beyond seeing the counterparty.

`ReadManagerCard` (#362) opens a manager's analytics card (`managerCard`, plugin-settlement): default roles manager,
department head and general director. Whose card: the own card always; with counterparty scope `department` the cards of
the managers below the viewer in the reporting hierarchy (any depth, whatever the department) and granted managers; with scope `all` every card; otherwise the answer is null,
like a missing manager. The figures cover only the manager's customers inside the viewer's counterparty scope
(`CounterpartyService.visibleFilteredQb`), and `customersTotal` against `customersVisible` shows when the view is partial.

`ReadAnalytics` (#363) opens the Analytics section and its report catalog (`analyticsReports`, plugin-analytics): default roles
manager, department head and general director (not the operator), delivered to existing roles by the additive release step. The catalog lists only reports the
caller holds the permission for; the rows of a report, once built, follow the counterparty scope (`docs/analytics.md`).

`settlementDocumentTypes` returns the document type list (code, label, category) with no counts and no counterparty
scope: it is ERP reference metadata (the registry plus codes seen on documents), carries no per-customer data, and
exists so the manager portal can colour types consistently without the scoped count aggregate. It sits behind the
same permission as the list, so a role that cannot read documents cannot read it either.

### ERP customer claims, sales corrections and order corrections (#333)

`visibleCustomerClaims`, `visibleSalesCorrections`, `visibleOrderCorrections` and `relatedErpDocumentCounts` need `ReadOrder`
(no new permission; every default role has it). The rows are limited to the counterparties the caller sees
(`CounterpartyService.visibleErpIdsSql`, the same scope as the settlement documents), applied before any client filter,
search or preset. Tombstoned rows (`isDeleted`) are never shown, and a document whose counterparty does not resolve is
invisible below scope 'all'. Decision: the scope is the counterparty scope, not the order scope, so the order code and id
of an order outside the caller's order scope are shown on a visible counterparty's document by design.
`relatedErpDocumentCounts` counts with exactly the same scope. Pinned by `access/document/erp-document-visibility.test.ts`.

### Order line changes (#372)

`Order.lineChanges` exists on both APIs and `Order.soldTotalWithTax` on the Admin API only. Both are fields of `Order`, so they
are reachable only through an order the caller may already read (Admin: the order scope; Shop: the owner). The Admin fields
also need `ReadOrder`. The Shop field returns only quantity events from documents whose ERP accounting block says
`reflectedInAccounting = true`; a document with no flags or with the flag
false or absent is never shown, which is stricter than the settlement list (hidden only when explicitly false). It carries no
money and the customer's order total is never reduced. Staff get every event and `soldTotalWithTax` (order total plus the
money effect of the corrections, floored at zero; null when the order has no changes). Sales documents (#394) feed the same field from the generic mirror `erp_sales_document`: customer-goods-return (negative
quantity and money), goods-and-services-sale, warehouse-order ("sent to picking") and tl-warehouse-work-result ("picked") are
informational and carry no money. For the customer a document counts only when it is posted and neither marked for deletion
nor deleted (the ERP's `reflect_in_*` flags are not used); staff also see unposted and marked documents. Links are exact id
matches only (order, realization, claim of the order, warehouse order); a document that names another order is never counted
and an unlinked one is not shown to anyone; a return row without its own order counts only when the header or the order's claim links it. A return that is not yet reflected in accounting shows as an event with no money. Only the source table part and explicit columns are read, so employee data of a work result is never selected. Customer claims are not a source: a claim moves no register in the ERP; when it changes a sale the ERP re-posts the
realization, which arrives as the realization's own change. ERP amounts are read as VAT-inclusive like `Order.totalWithTax`;
when the document says `amountIncludesVat = false` the line's VAT amount is added (a correction uses the VAT before the
change for its old amount). Both Admin fields are detail-only (about 5 queries per order, computed once per request), so
never select them in an order list. Pinned by
`access/order/order-line-changes.test.ts` and `order-line-changes.int.test.ts` (customer audience, foreign order, tombstones).

### ERP powers of attorney (#333)

`visiblePowersOfAttorney` needs `ReadCounterparty`; the `powersOfAttorney` count of `relatedErpDocumentCounts` (asked by
counterparty) is returned under the same scope, and only with `ReadCounterparty` (0 otherwise). Rows are limited to contracts whose local counterparty the caller sees
(`CounterpartyService.visibleIdsSql` on `contract.counterpartyId`, joined by the contract ERP id), so a row whose contract is
not synced locally is invisible below scope 'all'. Rows of a contract the ERP deleted (`isDeleted`) are hidden unless the
caller holds `ReadDeletedContractPowerOfAttorney`, granted in `default-roles.ts` to department-head, general-director,
security-officer and portal-admin, never to operator or manager; such rows are returned marked `contractDeleted`. Pinned by
`access/document/power-of-attorney-visibility.test.ts`.

### Partner owner and the counterparty scope (F6, staging check 2026-12-22)

A manager whose role scope is `own` also sees a counterparty linked today (`partner_counterparty`, validity dates) to a partner they own (`partnerOwnerSql`), in `AccessScopeService.applyOwnCounterpartyFilter`, so a client without an ERP-assigned manager is still in the book of the partner's owner. The write door of an acting session and of order readiness (`CounterpartyService.assertWritableOrOfOwnedPartner`) accepts the same owner, and a superior of the owner in the reporting hierarchy; any other caller keeps the old rule (assigned manager, branch, grant). Tests: `counterparty/counterparty-partner-owner-scope.int.test.ts` (real Postgres: owner, superior, manager of another partner, ended link, unlinked client).

### Contract files (#405)

A `ContractFile` (scan, power of attorney scan, other) belongs to an ERP contract and is never sent to the ERP. The file is not a Vendure Asset:
it lives as a private object (`contract-files/<uuid>` in the private files bucket, which the asset server does not serve) under its uuid, so it is absent from the admin `assets`
query and `/assets`, and leaves only through the controller below. The row is committed first under the contract lock and the file is written before it
(removed again if the commit fails); a replaced or deleted object is removed after the commit.
Admin `counterpartyContracts(counterpartyId)` needs `ReadCounterparty` and returns rows only for a counterparty the caller sees
(`CounterpartyService.findOneVisible`); `uploadContractFile`/`deleteContractFile` need `ManageContractFiles` (manager, department-head,
general-director; delivered to existing roles by the 1.1.50 release grant) and the contract's counterparty must be visible, a hidden or
missing contract answers the same error. Only PDF, PNG and JPEG files up to 20 MB are accepted, recognised by their first bytes, not by the declared type (scans delivered by the ERP may also be TIFF, `docs/contract-ownership.md`). Shop `myContractFiles` returns files of the caller's own
counterparty only. Download is `GET /contract-file/:uuid` (session): staff with `ReadCounterparty` for a visible counterparty, anyone else
for their own counterparty only, everything else a plain 404. A scan is required only for an active customer contract; the customers
list filter `hasUnscannedActiveContract` finds the counterparties lacking one.

Signed documents of an object (F3, staging check 2026-12-22): `uploadContractFile` of a kind some object type requires (`supplementary-agreement` of a rebate agreement) is also accepted for a contract of a counterparty the caller does not see, when the contract is one the named object covers and the caller sees the object (`SignedDocumentSubject.canAccessContract`; the rebate agreement answers with `RebateVisibilityService.assertAgreement`: the owner of the partner or a superior in the reporting hierarchy, or whole-company scope). Any other kind, a contract the object does not cover, and the partner of another manager keep the same "Contract not found". Only upload is widened: reading and deleting the file still follow the counterparty scope.

Amendment files (#469): `uploadContractFile` with `kind: "amendment"` and `amendmentId` has the same gate as any contract file (`ManageContractFiles`, visible counterparty, same error for hidden or missing) plus the amendment must belong to the uploaded contract. They are read through `contractAmendments(...).files` (`ReadCounterparty`, hidden counterparty: empty, so a role without `ManageContractFiles` can read) and downloaded by staff with `ReadCounterparty` for a visible counterparty only: a customer, a hidden manager and a guest get a 404. Matrix: `access/contract/contract-amendment-file.test.ts`.

`ManageContracts` (operator, manager, department-head, general-director; delivered to existing roles by the 1.1.143 release grant) gates `createContract`/`updateContract`; `contracts` and `contract` need `ReadCounterparty`. Every call needs a counterparty visible to the caller (writes also the counterparty write scope); a hidden contract answers `not found`. Details: `docs/contract-ownership.md`.

Slice 2: `renewContract` and `contractsExpiring` need `ManageContracts` (renew also the counterparty write scope); `contractAmendments` needs `ReadCounterparty` and a visible counterparty (hidden: empty). The bulk operation `renewContracts` needs `BulkRenewContracts` (department-head, general-director; delivered to existing roles by the 1.1.144 release grant) and checks scope per contract.
`contractsRegister` (#553) needs `ReadCounterparty` and lists only contracts of counterparties inside the caller's visibility scope (team included), the same scope as the counterparty contracts tab and `contractsExpiring`; it adds no scope logic. Pinned by `access/contract/contract-register.test.ts` and `contract-register.int.test.ts`.

Slice 3: `createContractCommitment`, `updateContractCommitment`, `deactivateContractCommitment` need `ManageContracts` and the counterparty write scope on the contract's counterparty (a hidden contract answers `not found`); `contractCommitments` and `counterpartyCommitments` need `ReadCounterparty` and a visible counterparty (hidden: empty list or empty totals). No new right. Consumption is read from the analytics service by the server with its own key, never by the browser. Pinned by `access/contract/contract-commitment.test.ts`.

Commitment fulfilment (#469): `ContractCommitment.fulfilment` (the latest worker judgement; null until judged) is a field resolver that throws without `ReadCounterparty`, even on a write result; the query `commitmentShortfallSummary(counterpartyIds)` needs `ReadCounterparty` and answers only for counterparties in the caller's counterparty scope (a hidden one is absent, as is one without a live commitment), at most 200 ids (`QUERY_TOO_LARGE` above). The same roll-up is the exported `CommitmentShortfallSummaryService.summarize` for other plugins. No new right. The mutation `decideCommitment(commitmentId, resolution, reason)` records the manager's decision on an unreachable commitment: `ManageContracts`, the commitment's contract must be visible to the caller (else not found), no new right. Pinned by `access/contract/contract-commitment-fulfilment.test.ts`.

Partner credit: `Partner.creditLimitAmount` and `Partner.creditTermDays` are field resolvers that throw without `ReadCounterpartyCredit` (a `ReadPartners` holder gets the rest of the partner); the manager portal asks for them in a separate query only when the user holds both rights. Pinned by `plugins/partners/src/__tests__/unit/partner-credit-resolver.test.ts` and, through the API, by `access/partner/partner-access.test.ts` ("partner credit figures").

Partner credit change (#471): `partnerCreditChangePreview` and `requestPartnerCreditChange` need `EditPartners` **and** `ReadCounterpartyCredit` and a partner in the caller's partner scope (an out-of-scope partner answers like a missing one); `partnerCreditChangeRequests` needs `ReadPartners`, returns an empty list for a partner outside the scope and masks the figures (and the text of a figure-bearing stale reason) to null without `ReadCounterpartyCredit`. No new right. Pinned by `access/partner/partner-credit-change-access.test.ts`.

Partner list columns and filters (#330 P1): `partners` carries `creditUsedMinor` and `turnover12mMinor` (ledger currency = channel default, `ledgerCurrency`; the sum of each visible open counterparty's positive balance, and the last 12 months of net turnover; `null` means no ledger data, never zero) and `territories` (all open partner territory members of any kind, as the `counterparty.territory` slice reads them: a partner may sit in several territories). The figures need `ReadCounterpartyCredit`, territories `ReadTerritories`; without the right the field is `null` / empty and filtering or sorting by it (`creditLimitAmount`, `creditUsedMinor`, `turnover12mMinor`, `territoryId`) is `Forbidden`. Only counterparties in the caller's counterparty scope are summed, and the limited partner view withholds all of them. Pinned by `plugins/partners/src/__tests__/integration/partner-list-figures.int.test.ts`.

Slice 5b: `contractLimitChangePreview` and `requestContractLimitChange` need `ManageContracts` **and** `ReadCounterpartyCredit` (the figures are credit data, the requester must see them) plus the counterparty write scope; `contractLimitChangeRequests` needs `ManageContracts` and a visible counterparty and, like the contract credit fields, returns the request rows (number, status, justification) with every amount and number of days null for a caller without `ReadCounterpartyCredit` (the stale-reason facts carry `exceededBy` null and the English `statusReason` of a cap-exceeded request is null, as it holds the figures). `contractLimitChangeContext` (the client picture shown above the request form) needs `ManageContracts` **and** `ReadCounterpartyCredit` and the same counterparty write scope as the preview; a hidden contract answers `not found`. No new right. Pinned by `access/contract/contract-limit-change.test.ts`. Every default role holding `ManageContracts` also holds `ReadCatalog` (category picker of the commitment form), pinned in `default-roles.test.ts`.

### Team table views (#320)

`ManageSharedTableViews` (department-head, general-director, portal-admin) creates, edits, deletes team-wide
table views and assigns the team default of a list. Reading and applying a team view needs only an
authenticated staff member: a view stores filters, sort and column choices (UI state), never rows, so it
cannot widen data scope; the data a view shows still passes the list's own permission and scope. Personal views
stay private to their administrator; a foreign personal view is a silent no-op.
Saved views are capped (name 80, pageKey 64 of `[A-Za-z0-9._-]`, filters 16 KB JSON, 100 columns, 50 personal per administrator and 50 shared per list). The query is `tableViews` (renamed from `myTableViews`), so the manager and server must ship together.

### Sales plans (#418)

`ReadSalesPlans` opens plans, `EditSalesPlans` changes a draft, `SubmitSalesPlans` (department head, general director) sends it to
the approvals service. The same right asks to cancel an approved plan (`requestSalesPlanCancellation`), for the plan owner and the `all` scope only; the deciders are chosen by the service (#446). Visibility and writes follow the plan tree, not only the role: a person sees the own line (a `head` or
`manager` line carrying their ERP user id, or a subordinate's line, in any plan, or the sub-department line whose people are all in their team) and everything
below it, the plan owner and the `all` scope see the whole plan, and the head of the plan owner (reporting hierarchy, any depth) reads it too. Nothing above the own line is shown. The `salesPlan` scope (manager `own`, head `department` = the caller's reporting team, general director `all`) follows the reporting hierarchy, never the department: it decides who may create plans (the departments of the team for the `department` level, `all` for any, `own` none) and
who reads whole plans. Plan against fact also needs `ReadAnalytics`. `ManageSalesPlanKpis` (general director, superadmin only; delivered by the 1.1.68 release grant) defines the KPIs and slice sets and is the only right that changes them; every plan reader (`ReadSalesPlans`) sees the KPI list, the slice set list and their members read-only, plus the frozen KPIs of a version. Access review: the right gates only definitions, never a plan or a figure; sets hold ids and names of masters (manufacturers, categories, counterparty groups, price types, organizations), not amounts, so reading them is safe; the picker used to add members (`ManageSalesPlanKpis`) returns at most 20 names of those masters. The list follows the latest revision, a revision list only the revisions with a line of the caller, and the justification is shown to readers of the whole plan only. Details and the role x level table: `docs/sales-planning.md`.

### Territories (#433)

`ReadTerritories` opens territories, `EditTerritories` creates them, changes members and assignee and requests transfers of counterparties between territories (the author must change the source territory; the target picker lists the territories of the channel from every department, name, department and head only; the approval itself belongs to the approvals service). Scope resource `territory`: manager `own` (the territories the manager currently serves, read only), department head `department` (the reporting team, the head and everybody below at any depth, whatever the department: reads the territories the team leads or serves, changes the ones it leads), general director `all`. A territory out of scope answers as missing. `BeTerritoryAssignee` (manager, department head; release 1.1.82) marks who may be chosen as the assignee of a territory: the picker query and `setTerritoryAssignee` / territory creation check it. `AssignTerritoryHead` (general director; release 1.1.193) names or changes the head of a territory; without it the head is the author and read-only (#513). `ManageSalesChannels` (general director, superadmin) maintains the company-wide sales channel directory in System settings; readers of territories read it. Defaults are delivered by release grants (releases 1.1.70 and 1.1.76, the latter for `ManageSalesChannels`). A reader of the receiving territory sees the name and ERP id snapshot of the counterparties of a transfer whose source is in another department, regardless of counterparty visibility (owner decision: the approver needs it). Details: `docs/territories.md`.

Partners across branches (ADR-009): a partner has no branch, so the `partner` scope (`own`, `department` = the reporting team, `all`) alone decides who sees the partner, whatever the branches of its counterparties. Inside a visible partner the counterparty list, the counterparty count, the sites (`partnerSites`, direct site links included) and the portal logins pass the caller's `counterparty` scope: a partner with counterparty 1 in branch A and counterparty 2 in branch B shows a branch A reader (branch scope) counterparty 1 only, count 1, and its sites only; a branch B reader sees the mirror picture and the whole-company scope sees both. A caller with the `partner` scope but without a matching `counterparty` scope sees an empty partner, not an error. Partner credit figures are explicit and not a sum, so they do not depend on the branch. Pinned by `access/partner/partner-branch-span-access.test.ts` (with the visibility cases of `partner-access.test.ts`).

Staff positions and vacancies (ADR-003, #471 P3.4): a partner's individual owner targets a `staff_position`, a territory assignee may carry one. `administratorId` on the position and on the assignee record is the current holder, written together with the dated `staff_position_holder` record, so readers and scope rules are unchanged. A position without a holder is a vacancy: it keeps its territories, the territory owner falls back to the head, an individual partner assignment stays with the vacant position. A position is visible to the whole-company scope, to the head it reports to (`headAdministratorId`), to the team that holds it and to the heads of the territories it is responsible for; a manager (`own` scope) sees no position and no vacancy list (`Forbidden`). `staffPositions` and the position mutations need `EditTerritories`, `territoryVacancies` needs `ReadTerritories`; appointing needs the person in the caller's team and holding `BeTerritoryAssignee`, and a held position is changed only by a caller whose team holds it (or the whole company). Holder changes and territory assignments are serialized by one lock (`staff-positions`), then the territory lock. Pinned by `plugins/territories/src/__tests__/integration/territory-positions.int.test.ts`.

Partner account owner (ADR-003, #471 P3.3): the owner is never stored on the partner. It is derived on every read: the dated individual assignment (`partner_owner_assignment`, one chain per partner, targets a `staff_position`) wins, even when its position is vacant; otherwise the primary territory's current assignee, else its head. The `partner` scope then follows the owner's reporting chain: a caller sees the partners owned by themselves and by everybody below them at any depth (`ReportingHierarchyService`), for `own` and `department` scopes alike, and a caller without an administrator or a partner without an owner sees nothing (fail closed). `partnerOwner` (`ReadPartners`) answers the card with the source, the history and how the caller reaches the partner (`all`, `own`, `team`); `setPartnerOwner` (`EditPartners`) needs the partner and the new owner in the caller's reporting scope, `clearPartnerOwner` (`EditPartners`) needs the whole-company scope. A change takes a day from today on and is serialized per partner (`partner-unlink` lock); a change on the day an assignment started corrects it. `staff_position` is a unique position with its dated holders in `staff_position_holder` (see "Staff positions and vacancies"). Pinned by `access/partner/partner-owner-access.test.ts` and `plugins/partners/src/__tests__/integration/partner-owner.int.test.ts`.

`ManagePartnerStructure` (general director, superadmin; release 1.1.149) moves counterparties between partners, splits and merges partners and resolves partner reviews (#474). It also opens the Partner sync page (`partnerSyncSettings`, `setPartnerSyncSettings`) and serves the counterparty group picker (`counterpartyGroups`, group names and company-wide counts of active counterparties, the same payload the sales channel managers get) for it; the two sync custom fields are internal and the mutation is their only writer. It is separate from `EditPartners`; the caller must still be able to edit every partner involved and write every counterparty moved. Each operation needs a reason, counts from today and writes one `partner_structure_log` row in the same transaction; a merged partner id keeps resolving to the survivor.

`resolveDualSegmentPrimaryTerritories` (#555 data step) is gated by Vendure's `SuperAdmin` permission, which no default role holds: no custom right, no scope. A non-superadmin is refused even with a valid confirmation token (`apps/server/src/__tests__/access/territory/primary-resolution-access.test.ts`). It writes no partner data beyond closing the loser membership, and the report rows carry only ids.

`closeInactiveCounterpartyLinks(dryRun, afterCounterpartyId)` (`ManagePartnerStructure`, whole-company partner and counterparty scope; no new right) closes the open partner links of counterparties the ERP marked inactive, as of today, one `close-inactive` log row each; it needs a dry run first and handles at most 50 batches of 200 per call. Pinned by `access/partner/partner-credit-init-access.test.ts` (head, manager and operator are refused, the general director gets the counts).
`sweepEmptyPartners(dryRun, afterPartnerId)` (`ManagePartnerStructure`, whole-company scope; no new right) decides every active partner without an open counterparty link: nothing attached gives `deactivated` (status `inactive`, one `retire-empty` log row), something attached gives `task`, an open link gives `hasLink`, anything else `skipped` (with the reason); dry run first, at most 50 batches of 200 per call, the live run is a one-time owner operation. Pinned by the same access test.

The partner log entries carry `details` (credit limit and term before and after, old and new responsible administrator), readable only through `partnerStructureLog` under `ManagePartnerStructure`; that right sits only in the general director role, which also holds `ReadCounterpartyCredit`, so the figures reach no role without the credit read. `contractCount` of the partner counterparties read counts only the caller's visible open links.

`partnerTaxIdOverlaps` (`ReadPartners`) is the warn control for one valid tax id (10 or 12 digits, not one repeated digit) under several partners (#474): it counts only live partners in the caller's partner scope and counterparties the caller sees, is paginated (take capped at 50, 10 partners shown per item) and merges nothing; the scope applies before grouping, so a manager sees a duplicate only when both partners are in their own scope, while a head with the whole scope sees all; staff merge through `mergePartners`. The manager portal shows it on the partners list to `ManagePartnerStructure` holders.

Security officer (release 1.1.233, #545): `ReadPartners` and `partner: 'all'`, read only, so the partner list, card, Finance tab and credit figures are visible company-wide; it holds no `EditPartners` or `ManagePartnerStructure`. Existing environments get both through the additive release grants.

Partner risk and blocks (#496, `docs/partner-risk.md`): `partnerRisk`, `partnerBlocks` and `partnerRiskRules` need `ReadPartners` and answer `PARTNER_RISK_PARTNER_UNKNOWN` for a partner outside the partner scope. `raisePartnerRisk`, `lowerPartnerRisk`, `recalculatePartnerRisk` need `ManagePartnerRisk` (department head, general director, security officer; `updatePartnerRiskRule` also needs the whole-company partner scope); `setPartnerBlock` needs `SetPartnerBlock` and `removePartnerBlock` needs `RemovePartnerBlock` (manager, department head, general director, security officer). The block level is derived, never sent: `PartnerSecurityLevel` (security officer) is security (a risk level it raised is lowered only by it), the partner's account owner is manager, a head above the owner in the reporting hierarchy is head; the relation is re-read under the partner lock at removal. Existing environments get the rights through the additive release grants of 1.1.258. Pinned by `access/partner/partner-risk-access.test.ts` and `plugins/partners/src/__tests__/integration/partner-risk.int.test.ts`.

Linked partner scope (`partner: 'linked'`, the operator default, release 1.1.181): read only, below `own` in rank, so any role with `own`, `department` or `all` wins; the level exists for the `partner` resource only. A partner is visible when it has an open link to a counterparty the caller already sees. Counterparties, sites, counts, search, pickers, `Counterparty.currentPartner` and commitment summaries stay inside the caller's counterparty scope. Partner-wide facts are withheld (`Partner.limitedView`): credit limit and term, review fields, the responsible manager (field and filter), owner card, lifecycle states and transitions, structure log, credit change requests, partner commitments (#498), and filtering by lifecycle state, review reason or responsible manager. Every other owner-based read sees no partner, and a write never passes (`PartnerScopeService.resolve(ctx, true)` has no linked mode). Pinned by `access/partner/partner-linked-scope-access.test.ts` and `plugins/partners/src/__tests__/integration/partner-linked-scope.int.test.ts`. `ReadCounterpartyRegistry` only opens the counterparty list in the manager menu and route; it is not a data boundary.

Counterparty registry (`ReadCounterpartyRegistry`, general director, security officer and superadmin by default, release 1.1.180): the manager portal's counterparty list (menu entry and `/customers` route). It is a portal entry only and grants or removes no server data access; `counterparties` still follows `ReadCounterparty` and the counterparty scope. Without it `/customers` leads to `/partners` for a `ReadPartners` holder and to the dashboard otherwise; the counterparty card and global search are unchanged.

Partner relationship state (L-1, `docs/partner-lifecycle.md`): `partnerLifecycleStates`, `partnerLifecycleTransitions`, `partnerLifecycleReasons` and `partnerLifecycleMethods` need `ReadPartners` and answer only for partners in the caller's partner scope; `recordPartnerLifecycle` needs `EditPartners` and the partner write scope; `refreshPartnerLifecycle` needs `ManagePartnerStructure` and the whole-company scope. No new right was added.

`ManageCommercialScope` (general director, superadmin since release 1.1.169; marketer) builds, previews, checks, saves, freezes and unfreezes applicability scopes of commercial rules from the slice catalog (#480, `docs/commercial-scope.md`). It is not given to managers: the preview lists customers of every department without applying counterparty visibility, like the discount rule editors. A slice that names its own permission (the counterparty credit limit needs `ReadCounterpartyCredit`, the client and partner member slices need `ReadCounterparty` or `ReadPartners`) is refused to a caller without it. Without that read right over the subject the caller gets counts only (`docs/commercial-scope.md`); partner names in the special terms registry, its search and grant lists need `ReadCounterparty` or `ReadCustomer`. The same right reads, drafts, publishes and retires the compatibility and limit policies of `docs/pricing.md` "Commercial policies". Matrix test: `scope/commercial-scope.test.ts`. The same right creates, publishes and retires mechanism templates and reads their drafts (`docs/rebate.md`, "Mechanism templates"; test `rebate/mechanism-template.test.ts`).

A settings administrator needs `ManageCommercialSettings` to write these rules and, to fill the scope of a compatibility or limit policy, the read right of the directory being picked: `ReadPartners` for partners, `ReadCounterparty` (or `ReadCustomer`) for counterparty groups, `ReadCatalog` (or `ReadProduct`, `ReadFacet`) for property values. The settings right grants none of them and the searches keep the caller's visibility. The form offers only the kinds the caller can search and names the missing right; a saved scope of another kind stays readable, is kept on save and its entries can only be removed. Mechanism templates have no scope pickers. Saving a draft holds the same line on the server: an id that is not already in the saved version is accepted only with the read right of its directory and inside the caller's partner or counterparty visibility; otherwise the save fails with one refusal that does not tell a hidden record from an unknown id.

Document templates (#484, release 1.1.189): `ReadDocumentTemplate` lists the template kinds and reads a body, `ManageDocumentTemplates` uploads a body (it resets the approval), `ApproveDocumentTemplate` approves it; the upload and approval rights are separate, so one holder of only the upload right cannot make a body printable. Defaults: general director and superadmin. The body is data held in the private files bucket and holds no counterparty data; printing an agreement supplement needs `ManageRebateAgreement` plus the partner scope of the agreement (`ReadPartners`), and its list and download need `ReadRebate` plus the same scope. Matrix test: `rebate/document-templates.test.ts`. See `docs/rebate.md` "Document templates".

`RecordRebateAcceptance` (general director, manager since release 1.1.192) records the acceptance of the terms of a rebate program on behalf of a partner (`recordRebateProgramAcceptanceOnBehalf`, `docs/rebate.md` "Client acceptance of program terms"); the caller also needs `ReadPartners` and the partner in the reporting hierarchy. Reading acceptances needs `ReadRebate` and `ReadPartners`. The shop mutation `acceptRebateProgramTerms` needs a signed-in customer and acts only for the partner of its own counterparty. `applyForRebateProgram` and `rebateOpenProgramsForMe` follow the same rule (`Permission.Owner`, partner derived on the server); an acting session is refused both `acceptRebateProgramTerms` and `applyForRebateProgram` (`docs/rebate.md` "Client portal of mass programmes"). Tests: `rebate/rebate-permissions.test.ts`, `rebate/rebate-client-view.test.ts`.

The bonus recipient label of a rebate agreement, program participation and settlement (`recipient`: counterparty id, ERP id and name, `docs/rebate.md` "Bonus recipient") is readable by everyone who can read that document (`ReadRebate`, or the write right whose mutation returns it), without a counterparty visibility check (#484).

`partnerPortalUsers` (`ReadPartners` and `ManageCounterpartyPortalAccess`, #471) is the read-only "Customer portal access" section of the partner card: per open counterparty of a partner the caller can see, the portal logins (active and deactivated) with e-mail, name and role. Counterparties come from the same visible links as `partnerCounterparties`, so a hidden counterparty is neither listed nor counted; the partner link grants nothing. It is bounded (50 counterparties a page, 20 logins each with the full `userCount`) and has no activation controls.

`partnersWithoutManager` (`ReadPartners`, #471) lists active live partners with no responsible manager: the whole-company partner scope sees all, a narrower scope sees one only through a counterparty of an open link that it can see (a partner without an owner never matches the owner-based scope). `portalUsersWithoutPartner` (`ReadPartners` and `ManageCounterpartyPortalAccess`, #471) lists active portal logins whose counterparty has no current partner, inside the caller's counterparty visibility. Both are read-only, paged (50 rows) and pinned by `access/partner/partner-defect-worklists-access.test.ts`; The group column, the ERP managers and the group filter (and `siteDefects`'s filter) read only the counterparties the caller already sees and are pinned by the same access tests; details in `docs/counterparty-ownership.md`. `similarNamePartners` (`ReadPartners`, no new right) groups live active partners by normalised name inside the owner-based partner scope: the group is counted only over the partners the caller reaches, and tax ids and counterparty counts read only the counterparties the caller sees; pinned by `access/partner/partner-similar-names-access.test.ts`.

`creditTermGaps` (`ReadPartners` and `ReadCounterpartyCredit`, #543) lists gaps in the payment terms of live active partners with a credit limit above zero, read from the active credit contracts of their open counterparties: a partner is listed only inside the owner-based partner scope and only through counterparties the caller sees. The `no-distribution` gap (limit with no contract carrying a limit or days) is a partner-wide fact and is given only to a caller whose partner and counterparty scopes are both whole-company. Read-only, paged (50 rows), filtered by the shared list filter engine over a fixed whitelist.

`partnerCandidates` masks `partnerId`, `partnerNumber` and `partnerName` of a partner the caller cannot see, while `linked: true` stays: a deliberate disclosure that the counterparty already has a partner.

`Counterparty.currentPartner` (counterparties list column, `hasPartner` filter, #471) shows the partner id, number and name only to a caller who holds `ReadPartners` and whose partner scope covers the partner; any other caller with `ReadCounterparty` gets `{id, number, name}` all null (the counterparty has a partner, which one stays hidden), and the `hasPartner` filter still counts it. Pinned by `access/partner/partner-column-access.test.ts`.

The territory rows about a counterparty (product violations, uncovered customers, product transfer fallback customers and product conflicts) carry `partner` only for a caller who holds `ReadPartners` and whose partner scope covers it, otherwise null; the pages are looked up in one query (`CounterpartyPartnerLookupService`, pinned by `counterparty-partner-lookup.int.test.ts`).

`partnerPlanTotalLevel`, `partnerPlanTotals` and `partnerPlanTotalsFor` (consolidated plan total per partner, read
only, #446, #471 P4.1) need `ReadTerritories` AND `ReadSalesPlans` and follow the `territory` scope, not the plan tree: amounts of
territories the caller does not see are never added or returned (only the mark `otherTerritory`), and a person outside the
caller's reporting team answers as missing. Plan lines name a partner (list, picker, write guard) only inside the caller's partner scope: `salesPlanFrozenPartners`, `salesPlanSubjectOptions(kind: partner)`, the line writers and `territoryOutsidePlanPartners` show no name, number or id of a partner outside it, and a filter by its id never matches (`SalesPlanPartnerAccessService`, pinned by `sales-plan-partner-access.int.test.ts` and the frozen and coverage integration tests). Details: `docs/sales-planning.md`.

### Bulk operations (#337)

One permission per operation type, never one for the whole menu item; the executor declares it and the catalog,
`previewBulkBatch`, `runBulkBatch`, `undoBulkBatch`, `bulkBatch`, `bulkBatchItems` and `bulkBatches` all check it
through `BulkExecutorRegistry` (the resolvers carry only `@Allow(Authenticated)`). Activation and the set-password mail (`counterparty-password-reset`, no undo) use
`ManageCounterpartyPortalAccess` (default roles: manager, department-head, general-director; the first two since 1.1.39, within their counterparty scope). Scope is checked per record, never per batch: at review and again at run time under
the row lock, a record outside the actor's scope is skipped with `out_of_scope` and never changed. A draft belongs to
its creator (only the creator reads or runs it); the history shows the batches of the operation types the viewer holds,
and counters and per-record rows are recounted over the records the viewer's scope covers. The portal readiness status (`inn-duplicate`) can reveal that another, possibly out-of-scope, counterparty with a live portal customer shares the INN; this is accepted. Tests: the access matrix
rows in `apps/server/src/__tests__/access/bulk`, and the plugin's real-Postgres scope tests.

### Check results and policies (#237)

`ReadCheckResults` is granted to every role that sees orders in the manager portal (operator, manager,
department-head, general-director, security-officer, portal-admin): the findings concern the orders they
already read, and `checkResults` still passes through the order visibility scope (a foreign order returns
nothing). `ManageCheckPolicies` (consequence policies) stays with general-director and portal-admin. It is a global (central admin) right on purpose: it edits the global default and every branch's override (`updateCheckPolicy`/`resetCheckPolicyOverride` take any existing `branchId`, an unknown one is rejected); there is no per-branch policy editor role. The same permission edits the `manager` subject's policies (reservation extension, price floor, #242): no stronger or dedicated permission, because the audience already can soften order controls; a branch override saved without a recipient inherits the global recipient.
`recomputeOrderChecks` writes results and takes the order lock, so it needs `ReadCheckResults` AND
`ConfirmOrder` (the permission of confirm and release, #233);
`@Allow` is any-of, so the second one is checked in the resolver. `setDraftOrderTradingPoint` (#245) needs core `CreateOrder`, resolves the order through `OrderVisibilityService` (a foreign order is `Order not found`) and accepts only active, visible points of the order's own counterparty; `setOrderDelivery` (placed orders) needs `UpdateOrder` with the same scope and point rule. The Admin API `cancelOrder` override (#231) keeps core's `UpdateOrder`; its order scope comes from the core order scope guard below. `ConfirmOrder` is broader than a
recompute strictly needs; accepted for now (owner decision). If a role must recompute without being able to
confirm, introduce a dedicated permission instead of widening this one.

### Confirming and correcting orders

Operator and manager work; the department head does neither (owner decision). `ConfirmOrder` covers `confirmOrder`
and `releaseOrderReservation`; corrections (`addOrderLineBySku`, `changeOrderLineQuantity`, `removeOrderLine`,
`splitOrderLinesByStock`, `orderLineQuote`, `setOrderContract`, `setOrderDelivery`) need `UpdateOrder`. The default
`department-head` role holds neither right (nor `CreateOrder`/`CancelOrder`); a migration removed `ConfirmOrder`
from existing environments. An admin can still grant either in the role editor. Pinned by
`access/order/order-correction-access.test.ts`.

### Core Admin API order operations (#248)

Core checks only channel and permission on its order operations, so one guard applies mivend's
order scope (`OrderVisibilityService`) to all of them; an order outside the caller's scope is
`EntityNotFound`, on read and on write. SuperAdmin is not scoped. The registry is
`packages/plugins/erp-order/src/core-order-scope/core-order-operations.ts`; a unit test walks
core's Admin API schema from `Query`/`Mutation` and fails when order data is reachable without
crossing a registered field.

| Class | Operations | Checked target |
| --- | --- | --- |
| Read | `order`, `eligibleShippingMethodsForDraftOrder` | order id |
| Scoped resolvers (overridden) | `orders`, `Customer.orders`, `OrderLine.order`, `Allocation.orderLine`, `Cancellation.orderLine` | the visible-orders query |
| Order writes | `transitionOrderToState`, `cancelOrder`, `modifyOrder` (+ its refund payments), `addNoteToOrder`, `setOrderCustomFields`, `addManualPaymentToOrder` | order id |
| Customer change | `setOrderCustomer`, `setCustomerForDraftOrder` | order id and the new customer's counterparty (`CounterpartyService.findOneVisible`; a customer without one only for counterparty scope `all`) |
| Draft writes | `deleteDraftOrder`, `addItemToDraftOrder`, `adjustDraftOrderLine`, `removeDraftOrderLine`, `setDraftOrder*`, `unsetDraftOrder*Address`, `applyCouponCodeToDraftOrder`, `removeCouponCodeFromDraftOrder` | order id (+ line id) |
| Payments, refunds | `settlePayment`, `cancelPayment`, `transitionPaymentToState`, `refundOrder`, `settleRefund` | payment / refund id |
| Fulfillments | `addFulfillmentToOrder`, `transitionFulfillmentToState` | order line / fulfillment id (every order it spans) |
| Notes | `updateOrderNote`, `deleteOrderNote` | history entry id |
| Exempt | `createDraftOrder` (new order); `updateCustomerNote` (customer note) | — |

Superadmin only (#437): the operations that skip a mivend control are refused for every other caller before core runs
(`superAdminOnly` in the registry; the reason names the mivend operation to use): `addManualPaymentToOrder`, `settlePayment`,
`cancelPayment`, `transitionPaymentToState` (use `confirmPaymentReceived`), `refundOrder`, `settleRefund` (use `recordPaymentRefund`),
`modifyOrder` (use the staff line edit mutations or `requestPriceAdjustment`), `setOrderCustomFields`, `setOrderCustomer`, and the
draft family (`deleteDraftOrder`, `addItemToDraftOrder`, `adjustDraftOrderLine`, `removeDraftOrderLine`, `setCustomerForDraftOrder`,
`setDraftOrder*`, `unsetDraftOrder*Address`, `applyCouponCodeToDraftOrder`, `removeCouponCodeFromDraftOrder`; staff place orders by
acting as the customer), `transitionOrderToState` (an order is cancelled with `cancelOrder` and moves on by payment and ERP facts, never by a staff state jump) and the fulfillment operations `addFulfillmentToOrder`, `transitionFulfillmentToState` (the shipment is a fact of the ERP). Kept for staff: `cancelOrder`, notes, `order` and
`eligibleShippingMethodsForDraftOrder` (reads) and `createDraftOrder` (an empty order that nothing else can fill). The access
matrix test `order/order-core-operations.test.ts` calls each restricted operation as every staff role.

Root operations go through `CoreOrderScopeInterceptor` (one `APP_INTERCEPTOR`, Admin API only,
decision in `CoreOrderScopeService`). A target whose row exists but has no order (a refund whose
payment is gone) is refused; an id that does not exist is left to core. A draft still in `Draft`
with no customer belongs to no scope: only `order` and `setCustomerForDraftOrder` (with an in-scope
customer) reach it, so any staff member can read such an empty draft (accepted: it holds no
customer data). A new-customer input whose email matches an existing customer is checked as
that customer, since core attaches the existing one. The schema test covers core fields only;
order fields added by mivend plugins are scoped by their own services (`OrderVisibilityService`). Core 3.7.3 never loads `Allocation.orderLine`/`Cancellation.orderLine` (the
field errors for everyone); keep them scoped, never exempt them. Dashboard access for roles below
portal-admin is unchanged: the Dashboard shows them only their scope.
Core lists a role, grants it and shows its administrators only to a user who holds every right of that role, so a role-assigning user would need the union of all rights. `portal-admin` no longer does (owner decision, migration 1791604000000): it holds only `ManageAdministratorLifecycle`, `ReadAdministrator`, `ReadSettings` and the read-only `ReadExchangeHealth`, enough to activate and deactivate staff accounts and assign any default role through `setAdministratorRoles`. It cannot open Roles & access (core would hide the other roles from it anyway) or act on sales data, and has no `UpdateAdministrator`. Core hides the general-director role and its holders from it, so no screen may rely on seeing them. A unit test pins the exact set. The manager shows default role names and descriptions translated by role code (`i18n/<locale>/roleLabels.ts`); a custom role keeps its own code and description, and the Vendure admin shows the English description.

## Bootstrap only creates (#374)

`default-roles.ts` is the **initial state**, not the enforced state. At server start `RoleProvisioning` creates a default role (permissions, description, default channel) and its `role_access_scope` row only when missing; an existing role or scope row is never modified, so edits made in the Admin UI (permissions, description, scope config) survive restarts and deploys. A deleted role or row is recreated with the defaults. `roleAccessScopeProvisioningStatus` (health alert) reports only absent scope rows, never an edited config.

**A new right or scope key for existing roles** is delivered by `grantMissingDefaultPermissions` (access-control plugin), driven by an explicit append-only list in `default-role-release-grants.ts` (`PERMISSIONS_ADDED_BY_RELEASE`, `SCOPE_KEYS_ADDED_BY_RELEASE`: release, role, right or scope resource). Rule, exactly: for each entry of an existing role (role absent or its scope row absent or unparseable: skipped, bootstrap creates it with the defaults) whose `(roleCode, grantKey)` is not yet in table `role_default_grant`, the step adds the right if the role lacks it (a scope key if absent, with the value from `DEFAULT_ROLES`, never changing an existing key) and records the pair, in the same per-role transaction under the role row lock. A recorded pair is never applied again, so a right an admin removes afterwards stays removed; nothing is ever removed or changed. There is no seeding from `DEFAULT_ROLES`: only listed entries are delivered, once. First run: every listed entry is unrecorded, so the 1.1.8 `ReadDeletedContractPowerOfAttorney` entry (four roles) is applied and recorded; a role that already holds it is only recorded. It runs automatically at the end of `node dist/migration.js run` (the production `migrate` step) and by hand with `pnpm --filter server roles:grant-missing`. To ship a new right: add it to `default-roles.ts` (for new environments) and append an entry to the list (for existing ones). A unit test fails when a default role holds a right that is neither in the frozen 1.1.18 baseline nor in the list. Removing or renaming a right needs its own migration.

**Exceptions to "bootstrap only creates"** (code- or environment-owned values):

| Where | Why it stays code/env-owned |
|---|---|
| default channel currency (`DefaultChannelCurrencyBootstrapService`) | follows `defaultCurrencyCode` of the environment; the catalogue is priced in one currency |
| mivend order status dictionary (`OrderStatusProvisioningService`, `source = 'mivend'`) | the order pipeline depends on its flags and ranks |
| online payment stub under `NODE_ENV=production` | an enabled stub is disabled, because it accepts any card |

Create-only: roles and scope rows, payment methods (`enabled` from the env only at creation), the freight shipping method (a different checker is only logged), the order-discount promotion (staff may disable it; a disabled one is logged at boot), the default branch, the cash and pickup methods, discount condition and operation kinds, the legal-name abbreviations seed. The boot reclassifiers (`discount-setup-reclassify`, `retro-bonus-rule-reclassify`) only touch ERP-owned rows still carrying a legacy `inactiveReason`; no admin edit can produce that value, so they cannot undo one.

## Rights disable actions, they do not hide information

A `Permission` gates an action (a mutation), never the sight of the status or the reason around it. A query that returns the state of an object (approval state, whether a request can be filed, payment state, why an order is held) is allowed for everyone who can read the object by scope (`ReadOrder` and the scope layer); the mutation behind the button needs the action permission. The client shows the information always and renders a forbidden action as a disabled control with a short note of the missing right (`frontend-rules` skill). Do not tie an informational field to an action permission.
Values that carry their own documented read permission or audience (cost, margin, floor price, rebate economics, the client restricted view) keep it; this section is about status, reason, hint and can-do flags.

### Disabled with a reason, never a silent redirect (#521, ADR-011)

An action the user lacks the right for is a disabled control with a tooltip naming the missing right and who can grant it
(ru and en); a tap shows the same text as a toast. A route guard never bounces silently: it shows a "no access" state with the
reason. One shared mechanism does this (`docs/architecture/spm/adr-011-access-ux-disabled-with-reason.md`). Data scope is unchanged.

### Who can create what (owner decision 2026-12-22)

| Creation | Right | Roles |
| --- | --- | --- |
| Special terms (discount request) | `RequestDiscountGrantApproval` | manager, operator, marketer, general director |
| Rebate agreement | `ManageRebateAgreement` (and `ReadRebate` to see it) | operator, manager, marketer, general director |
| Mass rebate program | `ManageRebateProgram` | marketer, general director |
| Marketing activity | `ManageMarketingActivity` | marketer, general director |
| Contract | `ManageContracts` | unchanged |
| Partner | `CreatePartner` (or `EditPartners`) | manager, operator (narrow create right), department head, general director (edit right) |

`CreatePartner` creates a partner from a counterparty the caller sees and nothing else: the caller becomes its responsible manager (a choice sent by the client is ignored), and `EditPartners` stays the right to edit all partners in scope. The department head does not request special terms and does not create a rebate agreement (he assigns and approves; migration 1791849000000). The manager lost `ManageMarketingActivity` (migration 1791848000000).

TEMPORARY grant (#527, until 2027-01-12): during a learning period the department head also holds every right of the manager and operator roles (union, including the creation rights above and order handling); data scope stays the reporting hierarchy. Migration 1791851000000 adds the rights and does not touch `default-roles.ts`, so the matrix above stays the permanent decision. Revert step: on 2027-01-12 the release owner orders a revert migration written from the then-current rights; the list in migration 1791851000000 shows what this grant added. A head who approves his own document is skipped by the no-self-approval rule.

An operator or manager writing a rebate agreement is held to the partners they see: save, submit, publish, state moves and
document printing check partner visibility on the server, as the reads do.

## Layer 3: `AccessScopeService` — one service, reused everywhere

**Per-request memo.** `resolveScope` is memoized per `RequestContext`, user and resource, because list resolvers ask for it per row. A grant or role change made earlier in the same request is not seen by later reads of that request; a failed lookup is not kept, so a retry re-reads it. Never hold one `RequestContext` across logical operations (a loop or background task): its memo and the per-request loaders are never refreshed. Batch loaders for nested fields (`CounterpartyBatchLoaders`, `ShopCollectionBreadcrumbsLoader`) use the same memoized scope and apply the same SQL filters as the per-row path.

**Team pickers and manager reassignment (#231).** Since Vendure 3.7.3, `AdministratorService.findAll`/`findOne`
hide every administrator holding a role the caller could not grant. `teamMembers` therefore lists
colleagues through `TeamAdministratorService` for every `'department'`- and `'own'`-scoped caller
(department-head, operator, manager): live administrators of the caller's own `branchId` plus every reporting
subordinate at any depth, whatever their branch (`ReportingHierarchyService`); a caller with neither sees none;
`'all'` lists every live administrator directly (Vendure's list would drop the same ones). Reassignment targets for
`'department'` are checked against the same set (branch members or subordinates), so a head can hand a customer to
a subordinate of another branch and to nobody else outside the branch; other scopes are unchanged. The customer-list
manager filter (`counterpartyManagerOptions`) deliberately lists only managers who hold visible customers: it filters
existing rows, the assignment pickers use `teamMembers`. Analytics manager visibility (`visibleManagerErpIds`) is the
viewer, their subordinates and granted managers, not the department. One rule for every non-`all` scope (`department` and
`own`): the reporting subordinates are added to the team, assignment targets and analytics managers; a subordinate's
name is shown and searchable in `/team` even from another department. This grants no administrator-management
permission. `teamDirectory` (`/team`) is a paginated list (`skip/take/search/filter`, `take: 0` for counts) over the same
branch scope. It lists live administrators only; inactive (soft-deleted) ones, the `inactive` status and its chip count are served solely to callers holding `ManageAdministratorLifecycle` (the Settings > Users gate), for everyone else that status is empty and deleted rows never appear. `take` is capped at 100. Names outside the caller's department are null
unless `teamVisibility` is `all`, and `search` never matches a name the caller cannot see (ERP id still matches). Approval escalation resolves its target by id directly (live administrators only),
not through `AdministratorService`, so the requester's grantable roles never hide a valid approver; the
step's `escalatesTo` role check still applies.

**Rule: row-level visibility filtering is a single, reusable service — never copy-pasted
`if`/`switch` role checks scattered across resolvers or domain services.**

Vendure has no built-in mechanism for row-level ownership beyond binary `Permission` checks —
this must be implemented at the service layer, mirroring the existing `myOrders`/`myDocuments`
pattern (`ctx.activeUserId`-scoped), just generalized to the `Administrator` side.

The Vendure superadmin role resolves to `'all'` for every resource, whatever the role scope config says; any other role still needs its `role_access_scope` row.

```typescript
type AccessScopeKind = 'own' | 'department' | 'all';

interface AccessScope {
    kind: AccessScopeKind;
    administratorId?: ID;
    departmentId?: ID;
    branchId?: ID;
}

@Injectable()
export class AccessScopeService {
    async resolveCounterpartyScope(ctx: RequestContext): Promise<AccessScope> {
        const admin = await this.getAdministrator(ctx);
        const maxScope = this.roleScopeConfig.maxScopeFor(admin, 'counterparty');
        switch (maxScope) {
            case 'all':
                return { kind: 'all' };
            case 'department':
                return {
                    kind: 'department',
                    departmentId: admin.customFields.departmentId,
                    branchId: admin.customFields.branchId,
                };
            default:
                return { kind: 'own', administratorId: admin.id };
        }
    }
}
```

`maxScopeFor(admin, resource)` is a small role → max-scope mapping (config, not permission
names) — this is what replaces the old `ReadOwnX`/`ReadDepartmentX`/`ReadAllX` permission
triplets. It can live as a plain lookup table keyed by `Role.code`, or as a custom field on
`Role`; either way, it is data, not new `Permission`s.

Every domain service that needs ownership filtering calls the shared service and translates the
result into a query filter — the translation is the only resource-specific part:

```typescript
async findVisible(ctx: RequestContext, args: ListArgs) {
  const scope = await this.accessScopeService.resolveCounterpartyScope(ctx);
  const qb = this.connection.getRepository(ctx, Counterparty).createQueryBuilder('c');
  switch (scope.kind) {
    case 'own':
      qb.where('c.assignedManagerId = :id', { id: scope.administratorId });
      break;
    case 'department':
      // `departmentId` never gates visibility of anything, here or anywhere else — see "Branch
      // scope is the only real filtering axis" below. `branchId` is the only real filter axis,
      // but *which column* it applies to is resource-specific (see that section) — for
      // Counterparty this is `c.branchId = :scopeBranch` with no `IS NULL` carve-out
      // (deny-by-default for unassigned rows); this generic example intentionally does not
      // prescribe the exact column/carve-out choice for every resource.
      break;
    case 'all':
      break;
  }
  return qb.getMany();
}
```

Resources whose visibility is derived from another resource (e.g. `/documents` inherits
counterparty visibility) call `resolveCounterpartyScope` directly — they do not get their own
`resolve<Resource>Scope` method duplicating the same logic.

### `Branch` is mivend's own entity; `Department` is a pure ERP mirror — never conflate the two

These are two different entities, owned by two different systems, and must never be treated as
interchangeable id spaces:

- **`Department`** (`packages/plugins/access-control/src/entities/department.entity.ts`) is
  entirely the ERP's own org-structure data — the ERP's "Подразделение". It is only ever upserted from
  Integration Service's `department` Kafka stream (`DepartmentService.upsert`); there is no
  manual-creation path. Treat it as read-only, informational org-structure data mirrored for
  display and for `Administrator.customFields.departmentId`/`Counterparty.departmentId` (both
  hold the ERP's `Department.erpId` directly, unresolved — that's correct here, since the whole point
  is to show "which ERP division" something belongs to). **`departmentId` must never gate
  visibility of anything, anywhere, full stop** (2026-09-20 product decision, corrects an earlier
  version of this doc/several services that did filter by it — see "Branch scope" below). The
  `AccessScopeKind` enum still has a `'department'` value for historical reasons — its cases in
  `AccessScopeService`/`CounterpartyService`/`OrderVisibilityService`/`ProformaInvoiceVisibilityService`
  no longer compare `departmentId` at all; renaming the enum value itself (e.g. to `'branch'`) stays open.
  **Confirmed against the real Kafka contracts** (`@nlightn22/event-contracts`,
  `counterparty_changed.proto`/`user_changed.proto`): ERP only ever sends `department_id` for
  both `Counterparty` and `Administrator`(`user`) — there is no `branch_id` field in either
  contract. The one place a `branch_id` field does exist on the wire (`warehouse_changed.proto`)
  is explicitly documented in that .proto's own comment as "ERP division/branch key
  (Подразделение_Key)" — i.e. the exact same ERP division-id space as `Department`, just reused
  for warehouses; ERP itself has no separate "branch" concept distinct from department at all.
  `branchId` as mivend understands it below is **entirely mivend's own invention**, never sourced
  from the ERP directly except as an optional convenience match against that same reused GUID (see
  `Branch` below) — flagged to the Integration Service team to reconsider that field's naming,
  upstream#140.
- **`Branch`** (`.../entities/branch.entity.ts`) is mivend's own entity for warehouse/ATP
  consolidation and branch-scoped access control — it is **not** a 1:1 mirror of anything in the ERP.
  A `Branch` row can be created two ways: resolved from an ERP-side branch/point code
  (`BranchService.upsert`, matched by `Branch.erpId`, itself the same GUID space as the ERP's
  `Department`/division concept — see `department.handler.ts`'s own comment for why that
  overlap is deliberate, not a bug) **or** created manually with no ERP link at all
  (`BranchService.createManual`, staff-managed, independent of ERP entirely — issue #80). Either
  way, **every real consumer of a `branchId` field must hold the mivend `Branch.id` (the
  Vendure-generated primary key), never a raw ERP id** — `Warehouse.branchId`
  (`WarehouseService.upsert`), `BranchSettings.branchId`, and the `AccessScopeService`/
  `RoleScopeConfigService` scope-config UI all use and compare `Branch.id` values.
  `Administrator.customFields.branchId` and `Counterparty.branchId` are written only by
  `BranchAssignmentService` (see "Automatic branch assignment (#65)" below), never from a raw ERP id.
  An order's/proforma invoice's branch is resolved at read time (`TradingPointService.resolveServicingBranchId`):
  the point's `servicingBranchId`, else the counterparty's `branchId`; an order, proforma invoice or payment with neither is hidden from every `'department'` scope and visible only to scope `all` (#286).
- **Unrelated naming collision, don't confuse the two**: `docs/architecture.md` also uses the
  word "Branch" for a completely different concept — a **deployed server instance**
  (`INSTANCE_TYPE=branch`, the "Central Hub / Branch Instance" topology). That has nothing to do
  with the `Branch` _entity_ described here; it's the same English word for two unrelated ideas
  in two different parts of this codebase's own vocabulary.

### Automatic branch assignment (#65)

Staff map ERP departments to mivend branches in one table (`department_branch_mapping`: unique
`departmentErpId`, `branchId` FK to `Branch`), edited in the manager portal under Settings >
"Departments to branch" (permission `ManageAccessControl`, central only). No heuristics: a mapping
applies to its department and is inherited by every descendant, the nearest mapped ancestor-or-self
wins. Cross-branch containers (tree roots, the office subtree) stay unmapped, so deny by default.

- **Administrator**: `branchId` is resolved from `customFields.departmentId`; an unmapped department
  gives `null` (branch-scoped roles see nothing). `createAdministratorFromErpUser` refuses to create
  a login while the user's department is unmapped.
- **Counterparty**, first match wins: manual override (`Counterparty.branchOverrideId`, set by
  `setCounterpartyBranchOverride`, never overwritten, clearing it re-runs the rule), the primary
  manager's department through the mapping, the counterparty's own stream `departmentId` through the
  mapping, otherwise `null`. There is no default-branch fallback for visibility.
- **One writer**: `BranchAssignmentService` (access-control) writes both fields, only that key, on the
  central instance only (a replica receives the result). `EmployeeService.upsert` calls it too.
- **Triggers**: user event and administrator link, counterparty event, manager reassignment, mapping
  set/clear (reconcile of the affected subtree in the same transaction), a department created or
  reparented, and the scheduled backstop `access-control-branch-assignment` (every 15 minutes).
- **Concurrency**: every reconcile takes the advisory lock `branch-assignment` inside its transaction and
  re-reads the department tree and mapping under it, so a user event racing a mapping edit ends on the
  final mapping (`docs/concurrency.md`). A writer may hold a row (its own write) while it waits for the
  lock, so reconcile selects rows `FOR UPDATE SKIP LOCKED`: it first lists the candidate ids, locks them,
  and reports the ids it could not lock. Those exact rows are re-run after the holder commits
  (`BranchAssignmentRetryEvent`, short delay, at most 5 attempts, then an error log; the backstop is the last
  resort). That removes the lock-order cycle without a global row-lock order and without a stale row.
  A mapping edit reconciles its whole subtree inside the outer transaction, so the advisory lock is held
  until that commit; per-batch locking applies to `reconcileAll` (the backstop) only.
- **Cheap paths**: counterparty and user events reconcile only when a branch input changed (department,
  manager, override; a new row always does) or the stored branch differs from the resolved one; the input
  snapshot is a JSON array, so no value can collide with a delimiter. A full reconcile (backstop) runs in
  ascending-id batches of 500, one lock per batch, so events never queue behind a whole scan. Stream writes
  touch only their own columns (`repo.update`), never `branchId`/`branchOverrideId`, so a stale full-entity
  save cannot revert a reconcile.
- **Override write path**: `setCounterpartyBranchOverride` lives in the counterparty plugin
  (`CounterpartyBranchOverrideService`): it checks the row with `assertCounterpartyWritableInScope` (so a
  branch-scoped caller cannot touch a foreign row), writes through `DepartmentBranchMappingService`
  (the replaced value is read under the row lock by the same statement), and records a Counterparty version
  entry (`branchOverrideId`) like a manager reassignment. A `ManageAccessControl` holder resolves to the
  scope configured for their role (default roles: `all`), not a guaranteed `all`; a holder with
  `department`/`own` scope can also move their own counterparty out of their branch, because the check looks
  at the current row only.
- **Branch deletion**: the mapping FK is `ON DELETE RESTRICT`, so a branch referenced by a mapping cannot be
  deleted. `branchOverrideId` has no FK (varchar); no code path deletes a branch.
- `TradingPoint.servicingBranchId` still defaults from the counterparty's branch at creation only.
- Dev seed: seed gateway record `departmentBranch` (the mapping saved through `setDepartmentBranch`); production is
  never seeded (the integration contour may be, for development checks).

### Visibility grants (#123)

Effective visibility is an additive union, deny by default: own clients, plus the clients of the managers
granted to the caller, plus (branch-scoped roles) the primary branch, plus everything for `all`. A grant never
removes base access. `AccessScope.grantedManagerIds` carries the granted managers (Administrator ids as
strings); `AccessScopeService.managerClause` / `applyOwnCounterpartyFilter` turn the set into SQL, and every
consumer (`CounterpartyService` lists, KPIs, totals and `findOneVisible`, `assertCounterpartyWritable`,
`OrderVisibilityService`, `ProformaInvoiceVisibilityService` and payments through it, the reservation and
payment reconciliation lists) uses them, so counters and pagination totals cover the same rows as the list.
For a `department` scope the caller's own clients are part of the union too.

- **Entity** `VisibilityGrant` (access-control, `UuidEntity`): grantee Administrator id, subject as
  `subjectKind` + `subjectRef` (only `manager`, a closed technical discriminator; later kinds such as a branch
  plug in by extending `VisibilityGrantReader`), optional `validFrom`/`validTo` (null = open; `validTo` is
  exclusive), `reason`, `grantedByAdministratorId`, `revokedAt`/`revokedByAdministratorId`. Rows are never
  deleted: revoke sets `revokedAt`, an expired grant just stops matching. Status is derived: active,
  scheduled, expired, revoked.
- **Permission** `ManageVisibilityGrants` (default roles: department-head, general-director, portal-admin).
  `ManageAccessControl` holders may grant any manager to anyone. A holder of only the new permission can
  grant only when both the grantee and the manager are in the caller's visible team (`TeamAdministratorService`,
  the own branch) or, for the manager, among the caller's own granted managers, and never to themselves. A
  grant to oneself is refused, so a caller cannot widen their own scope. The same rule limits revoking (the
  granter may always revoke their own grant) and which grants the list shows.
- **Writer** `VisibilityGrantService` (counterparty plugin, next to the other audited writers; central only):
  an advisory lock `visibility-grant:<grantee>` serializes grants of one grantee, so an overlapping period of the
  same manager is refused race-free; revoke locks the row (`FOR UPDATE`), a second revoke is a no-op. Every grant
  and revoke is one `EntityVersion` entry (`VisibilityGrant`, actor, reason as the comment).
- **API** (admin, `ManageVisibilityGrants` or `ManageAccessControl`): `visibilityGrants` (paginated, status and
  name search), `grantManagerVisibility`, `revokeVisibilityGrant`, `unsortedAdministrators`. Manager portal: Settings >
  "Visibility grants" and "Unsorted" (administrators without a branch only).
- **Unsorted list**: live administrators with no `branchId` whose roles do not already see everything.
- **Counterparties without a branch (#124)**: a tab "Counterparties without a branch" of the Data quality page
  (`/partners/defects?tab=branchless`, filters under the prefix `bl`). Query `counterpartiesWithoutBranch(filter, take,
  skip)` (`ReadPartners` and `ReadCounterparty`): active counterparties with `branchId` null, one row each with the
  current partner and the partner's responsible manager, inside the caller's counterparty scope (a counterparty the
  caller cannot see is never listed), by name, at most 50 a page, the shared counterparty filter. The row action
  picks a real branch from the branch list and calls `setCounterpartyBranchOverride` (`ManageAccessControl`; a holder
  without it sees a disabled button with the reason); the override is journaled as a `Counterparty` version entry,
  never overwritten by the automatic rule, and clearing it re-runs the rule. It replaces the old counterparties panel
  and the query `unsortedCounterparties` of the Unsorted settings page.
- Not replicated: grants live on the central instance; branch instances do not read them yet (tracked in #267).

### Reporting hierarchy is the axis for heads and managers (target, #445)

Counterparty, order and document visibility keep the branch rules below, with one read-only addition decided on
2026-12-08 (#467, built): a counterparty is also visible to a viewer when its assigned manager (`assignedManagerId`) is in
the viewer's reporting team (the viewer and every subordinate at any depth, whatever branch). Its orders and documents
(proforma invoices, settlements, contracts, trading points, payments) are readable too, so the card is not empty. The
hierarchy never grants a write: ERP exchange, order routing, the servicing branch, commission and who may change, confirm
or send an order stay by branch, and `assertCounterpartyWritable` is unchanged (the one door beside it is `assertWritableOrOfOwnedPartner`, used only by the acting-session start and order readiness: the owner of the partner of the client, or a superior of that owner, "Partner owner and the counterparty scope"). Scope `all` and branch-less customers are
unchanged, and a viewer with no subordinates sees nobody new. The team is the one of "One hierarchy core": an inactive link is skipped, so its people's customers stay readable to the head above, while its own customers are not added.

How it is built: `AccessScope.teamManagerIds` (administrator ids of the subordinates, from
`ReportingHierarchyService.team`, bounded at 5000) is filled for a `'department'` counterparty/order/proforma scope only
when the request is a GraphQL request made of queries (`isReadRequest`). A mutation, a job, a consumer or a request that
cannot be read gets no team (a GET with `?query=` has no body, so a client must send POST to get it; a team over the bound of 5000 people logs a warning and falls back to the branch rule), so every existing write gate (`findOneVisible`, `OrderVisibilityService.visibleIds`,
core order operations, `assertCounterpartyWritable`) stays by branch without a change at its call site. The one read
SQL term is `AccessScopeService.managerClause`: `assignedManagerId = ANY(:visibleManagerIdsTeam)`, a single array
parameter, never an `IN` over the team and never built for an empty team. Every read path takes it from there:
counterparty list/page/count/summary/by-id/suggest/search (`applyCounterpartyVisibilityScope`), `visibleErpIdsSql`
and `visibleIdsSql` (settlement, documents, ERP documents, credit terms, trading-point lists, discount setups, fading
base, powers of attorney), `OrderVisibilityService` (orders, aggregates, search, notifications), and
`ProformaInvoiceVisibilityService` (proformas, payments, reconciliation issues). The territory member add and fill
mutations opt in explicitly (`visibleFilteredQb(ctx, filter, true)`), because territory membership is scoped by the
hierarchy and not by the customer's branch; they still write only a territory row. The list option `myTeam` narrows to the
viewer and the subordinates. Everything that is about a head's area of
responsibility (territories, coverage and control lists, Work task grouping, manager cards, approvals) must follow
the reporting hierarchy: the head and all subordinates down the chain at any depth, whatever department, branch or
territory they sit in. The source is the `employee-manager` stream (`managerUserIds` point up from the subordinate).
The department stays a reporting cut (for example in plans), never an access rule; sales plans and plan KPIs follow it too (2026-12-08). Built in #445 for territories (visibility, head and assignee, coverage lists, the Work task recipient) and the manager cards.

#### One hierarchy core (2026-12-18, #516)

The core is `packages/plugins/access-control/src/hierarchy/`; only it reads `employee_manager`. A module asks it and
decides what its action does with the answer. The branch rule below is a different rule and is unchanged.

Owner decisions:

- A head at any level above (head, head of the head, and so on) may do everything the levels below may do for their
  subordinates. An action limited to the direct head is an explicit, documented exception.
- An inactive link does not cut the chain: it is skipped and the people below it belong to the next active head above.
- Such a gap is listed in the data quality section, to be fixed in the ERP.

Rules:

| Case | Rule |
| --- | --- |
| Active | The person's row is `isActive` and not `isDeleted`; a person without a row counts as active. |
| Inactive or deleted link | Walks pass through it; it is nobody's head and nobody's subordinate. |
| Deleted administrator, or no account | Still a member by ERP id; `heads` passes over to the next head up. |
| Gap with no managers above | The people below have no head; the chain cannot be bridged and the gap is listed. |
| Several heads | All of them count; a person is counted once. Cycles end the walk. |
| Top | The one active `ROOT_ROW`; none when there are zero or several. |
| Task with one recipient (unassigned territory) | Documented exception: the first active head in ERP order, account not required (`nearestHeadSql`); Work walks up from them. |

API: `ReportingHierarchyService.team` (subtree), `heads` (nearest active heads with an account), `graph` (active edges:
`subtree`, `directs`, `tops`, `path`), `departmentsOf`; SQL fragments `nearestHeadSql` (nearest active head, account not
needed, first in ERP order) and `TOP_ERP_ID_SQL`. Data quality: Admin API `reportingHierarchyGaps`
(`ManageAccessControl`, paginated): the inactive people who still have active direct subordinates, and who takes over.

Guard: the lint rule `hierarchy/no-own-hierarchy-walk` refuses the entity, the table and `managerErpIds` outside the
core (the sync handler, migrations and tests excepted), and a `subordinates`-like function built on a department or
branch field. The second check is by name only, so review covers the rest (`access-control-review` skill).

### Branch scope gates counterparties, orders and documents; the hierarchy adds people — `departmentId` never gates anything

> Built (#467): the hierarchy adds read-only visibility of the customers of the reporting team across branches (queries only), see "Reporting hierarchy is the axis" above. Everything below is the branch rule that still gates writes, exchange and routing, and it is the whole rule for a mutation, except the two hierarchy opt-ins: territory member add/fill and manual partner creation (`createPartner`: the chosen counterparty and sites may belong to a subordinate's client of any branch; only partner rows are written, never the customer).

**`departmentId` (the ERP's own "Подразделение") is pure display/informational data — it must never
gate visibility of anything, in any resource, full stop.** `branchId` (mivend's own `Branch`
entity) is the sole real access-scope filter. The `AccessScopeKind` enum still has a
`'department'` value and `AccessScope.departmentId` still exists as a field for now (legacy
naming — renaming to something like `'branch'` is an open question for issue #123, not done
yet), but every consumer's `'department'` case must compare `branchId` only, never
`departmentId`. This corrects an earlier version of this section/several services
(`CounterpartyService.findVisible`, `AccessScopeService.assertCounterpartyWritable`,
`OrderVisibilityService`, `ProformaInvoiceVisibilityService`) that did filter by `departmentId` — see
"Branch vs Department" above for why, and for the confirmed proto evidence that the ERP never sends a
distinct "branch" concept at all.

When an administrator's `customFields.branchId` is set, it is applied as the sole scope filter
for `'department'`-kind scope (name aside). Central-only roles (`general-director`,
`portal-admin`) have `branchId = null` — no branch filter is applied, they see everything.

**Where `branchId` actually lives is not the same field for every resource — this was a real
design decision, not an oversight:**

- **`Counterparty.branchId`** is the customer's _home/reporting_ branch — display/default-
  assignment field, **and, as of the round-3 correction below, also the real access-scope filter
  for the `Counterparty` record itself** (explicit product decision, security takes priority over
  the chain-account precision concern that originally argued against this — see that concern
  below, still real, not yet solved). A chain/network customer (e.g. a multi-location fuel
  station chain) can have trading points served by several different branches; filtering the
  parent `Counterparty` record by its single `branchId` can therefore still hide it from — or
  wrongly show all of it to — a branch that only services part of it. That imprecision is an
  accepted, known limitation until issue #65/#123's real per-entity branch-assignment/triage
  workflow ships; it does not justify going back to no filtering at all, per the round-3 decision.
  **Historical bugs, fixed (2026-09-20, three rounds)**: (1) `CounterpartyService.findVisible`/
  `AccessScopeService.assertCounterpartyWritable` used to filter by `c.branchId =
scope.branchId` anyway. It "worked" only by accident — `Administrator.customFields.branchId`
  and `Counterparty.branchId` both held the same raw, unresolved ERP id before the "Branch vs
  Department" fix above, so the comparison coincidentally matched; once
  `Administrator.customFields.branchId` was fixed to hold a real `Branch.id`, that accidental
  match broke and department-scoped staff with a branch assigned saw **zero** counterparties.
  (2) The first fix's replacement — filtering by `departmentId` instead — was itself wrong per
  the corrected rule above (`departmentId` must never filter anything). That round's replacement
  — applying **no filter at all** for `'department'`-kind scope, on the reasoning that
  `Counterparty.branchId` had no automatic-assignment worker yet (issue #65, now implemented; see "Automatic branch assignment") so filtering by
  it would show zero counterparties to every branch-scoped role — was itself rejected as a
  security regression (round 3, same day, explicit product decision): a branch-scoped manager
  must never see a Counterparty that isn't theirs, full stop, even if that means they see none
  until #65/#123 ships. **Current, correct state**: `'department'`-kind scope filters by
  `c.branchId = scope.branchId` (exact match) in both `CounterpartyService.findVisible`/
  `findVisiblePage`/`findOneVisible` and `AccessScopeService.assertCounterpartyWritable`.
  Deliberately **no** `OR c.branchId IS NULL` carve-out — an unassigned Counterparty is invisible
  to every branch-scoped role (deny-by-default), visible only to `'all'`-scope roles
  (general-director, portal-admin), until issue #65/#123's real assignment/triage workflow
  populates `branchId` for real accounts.
  A user-supplied narrowing filter (`findVisiblePage`'s `options.branchId` — e.g. a manager-portal
  UI dropdown) is applied in addition to this scope filter, never instead of it; it cannot widen
  what a branch-scoped caller sees.
- **An order's branch is resolved at read time (#263)**, never from its placement-time
  `customFieldsBranchid` snapshot and with no `IS NULL` carve-out: the order's trading point
  `servicingBranchId`, else its counterparty's `branchId`; with neither, the order is visible only to scope `all` (#286). A
  `'department'` scope sees orders whose resolved branch equals `scope.branchId`, plus own and
  granted managers' clients. External (ERP) orders have no snapshot, and a counterparty that moves
  branch takes its orders along. Proforma invoices (and payments and payment reconciliation issues,
  which inherit their scope) follow the same chain through their order's trading point; a contract
  proforma without an order resolves via its counterparty. `OrderVisibilityService`, the reservation
  reconciliation issue list and `ProformaInvoiceVisibilityService` share `readTimeBranchClause`. `TradingPoint.servicingBranchId` defaults to the
  counterparty's `branchId` at creation and is overridable per point for chain accounts.
  The default branch is not part of this chain (#286); it stays a fallback for guests and branch-less customers (`docs/pricing.md`).
  The snapshot is still written and read by stock location, MOQ, reservation and sync code; only scope ignores it.
- **The preferred trading point is self-healing, and reading it can write.**
  `TradingPointService.getPreferredForCustomer` — used by the Shop API `preferredTradingPoint`
  field, proforma invoices, MOQ and order placement — runs one atomic `UPDATE ... RETURNING` on the
  customer row. If the stored preferred point is missing, inactive or hidden by the customer, it
  is replaced by the counterparty's first active, visible point (ordered by name); a working
  choice is never touched. A customer never has to pick a point by hand, and the placement-time
  order branch above is therefore resolvable for any customer whose counterparty has a point. The
  point always comes from the customer's own counterparty, so it cannot widen scope. If the
  counterparty has no usable point, the stored value is left as is.

This is the standard **Key Account Management vs. Territory Management** split used in mature B2B
CRM/ERP systems (Salesforce territory model, SAP Account/Territory): one axis owns the commercial
relationship and commission ("зачёт" always goes to `Counterparty.assignedManagerId`, regardless
of which branch's trading point closed the sale), a separate axis owns local operational
execution (visits, logistics, fulfillment) per location. Do not collapse these into one field —
that collapse is exactly the failure mode this split prevents.

**Key account manager read exception:** `Counterparty.assignedManagerId` must always grant that
manager read access to their account's trading points/orders/reservations **regardless of
`branchId` scope** — this is a read exception layered on top of the normal branch filter, not a
widening of that manager's own `branchId`. Implement it as an explicit `OR assignedManagerId =
:id` alongside the branch filter in `findVisible`-style queries, never by setting the manager's
own `branchId` to `null`/`all` — that would over-grant visibility into unrelated customers in
every other branch too.

Commission/credit-limit ownership always follows `Counterparty.assignedManagerId`. Do not attempt
to split commission by trading point when a chain account's locations span branches — this was a
deliberate business decision, not a modeling gap.

`TradingPoint.servicingManagerId` (per-point operational assignment, distinct from
`servicingBranchId`) is explicitly **not modeled yet** — today's scope is branch-level
distribution control only, not per-outlet. Add it only if per-point visit/audit assignment
becomes a real requirement, not preemptively.

---

### Custom fields are read-only to clients by default (#266)

`CustomFieldWritePolicyPlugin` (`apps/server/src/custom-field-write-policy.plugin.ts`, last in `plugins`) marks every
custom field `readonly: true` unless it is listed in `CLIENT_WRITABLE_CUSTOM_FIELDS`. Readonly strips the field from the
`Create/Update<Entity>CustomFieldsInput` types and the interceptor rejects it ("is readonly"); services still write it.
`OrderLineCustomFieldsInput` keeps readonly fields in the schema, so the interceptor is the only barrier there.

- Startup refuses to run (`onApplicationBootstrap`) if any custom field is writable and not in the allow-list, e.g. a plugin ordered after the policy plugin.
- A new custom field needs no flag: it is service-only. To let a client set it, add it to the allow-list with the reason.
- Guard: `apps/server/src/__tests__/unit/custom-field-write-policy.test.ts` builds the Shop and Admin schemas from the real
  config and fails if any Create/Update input exposes a field outside the allow-list.
- `public` only controls reading in the Shop API; it never makes a field writable.
- Internal fields written by staff (the manual price reason, the placing administrator) are `public: false`, hidden from the Shop API.
- Shop/Admin introspection is off when `NODE_ENV=production` (it lists every writable input).

### Scope guards on permission-only reads

A permission alone never exposes another scope's rows. These Admin API reads re-check scope in the backend:

- `orderReservations(orderId)`, `orderReservationTermRequests(orderId)`, `orderReservationEnds(orderIds)` (up to 100, narrowed to visible orders) and `availableStock(orderId)` resolve the order through `OrderVisibilityService` first (`ReservationAccessService`); an order outside the caller's scope is "Order not found".
- `entityVersions` / `entityVersionsForEntities` drop refs the caller may not see. Owning plugins register a per-entity rule in `EntityVersionScopeRegistry` (counterparty plugin: `Counterparty`, `TradingPoint` via the owning counterparty's scope, `VisibilityGrant` via the grant-management permissions plus the `visibilityGrants` list rule, so a grant hidden from the list has no visible history). A branch that only services a trading point reads that point by id but gets no history of the point or its counterparty; superadmin sees every entry. Grant history also needs `ManageVisibilityGrants` or `ManageAccessControl`: a scope-`all` role without them gets none. An entity name with no rule is visible only with counterparty scope `all` (deny by default).
- `changeJournalForEntity` (#323, `ReadChangeJournal`) uses the same `EntityVersionScopeRegistry` rules as entity history; the cross-entity `changeJournal` list is served only to counterparty scope `all`, an empty page otherwise. See `docs/change-journal.md`.
- Applicability scope reads (`previewScope`, `checkScope`, `checkApplicabilityScope`, `scopeValueLabels`, `scopeRegionOptions`, `ManageCommercialScope`) apply the caller's own counterparty, partner and order visibility (`ScopeVisibility`): totals and lists cover visible records only (`limited: true`), a hidden subject answers like a missing one. A caller without the subject's read right gets whole-base counts and nothing else. Saved trees, freeze membership and the rule engine port evaluate the rule itself, not a caller's view. Products are not narrowed. Pinned by `access/scope/commercial-scope-visibility.test.ts`.
- `availableStock` without an `orderId` stays unscoped on purpose: stock is not branch-scoped data.
- Admin `tradingPointsWithoutLocation` (#315, operator report) returns full `TradingPoint` rows unscoped to `ManageErpIntegration` holders on purpose; the admin geo queries (`searchAddress`, `suggestAddress`, `reverseGeocode`, `geoConfig`) need `ReadCustomer` plus `ReadCounterparty` and return no business rows.
- Admin `tradingPoint(id)` returns a point whose counterparty is visible, or (a `'department'` scope) whose read-time branch is the caller's: so the default branch reads a branch-less client's points and an override moves the read. This is a by-id read only, for logistics: the servicing branch sees that point's address and contacts on purpose, plus orders/proforma invoices placed on it. The counterparty and all its business data (settlements, contracts, documents, other points, team) stay with the counterparty's own branch, and read-only with the reporting team of its assigned manager (#467): the point is not in the servicing branch's counterparty lists, nested `Counterparty.tradingPoints`/`teamMembers` are empty for a hidden counterparty (reached through an order's customer), and point writes stay counterparty-scoped (`assertCounterpartyWritable`). Known limitation, accepted by the owner: the scalar fields of that hidden counterparty (INN, branch, assigned manager, credit for `ReadCounterpartyCredit`) stay readable, while its points, team, portal users and linked customer are empty through the order's customer; such split clients are rare.
- Admin `customers` and `customer(id)` (#263) are overridden in the counterparty plugin: a portal customer inherits its counterparty's visibility (`CounterpartyService.findVisible`/`findOneVisible`), a customer without a counterparty is visible only to scope `all`, and a hidden one answers like a missing id. The caller's filter is ANDed with the scope, an OR filter is nested so it cannot widen it.
- Admin `globalSearch(term, limitPerKind)` (#345, `staff-search` plugin) searches partners, customers, orders, proforma invoices, settlement documents and discount registry entries with exactly the scope of the kind's own list. Each entity plugin registers a provider in `StaffSearchRegistry` that builds on its list's own scope code (`CounterpartyService.visibleFilteredQb`, `OrderVisibilityService.applyVisibility`, `ProformaInvoiceVisibilityService.applyScope`, `SettlementAdminListService.baseQuery`, `DiscountRegistryService.findAllPaginated` with `PriceTypeAccessService.allowedCodes`); a new searchable kind must do the same and never read its table directly. The query needs only a signed-in administrator; a kind is skipped (no group, no query) unless the caller holds the read permission of the kind's list (`ReadCustomer` or `ReadCounterparty`, `ReadOrder`, `ReadProformaInvoice`, `ReadSettlementDocument`, `ReadCatalog`). The `partner` kind (`ReadPartners`) builds on `PartnerReadService` (partner scope; a counterparty name or tax id matches only through an open link to a counterparty the caller sees); a holder of `ReadPartners` gets no `counterparty` hit for a counterparty whose partner is inside their partner scope (that one is found as the partner). A kind that fails is logged with its name and left out; the others still answer. Pinned by `access/global-search/global-search-scope.test.ts`: for every actor, a row is found if and only if that actor's own list shows it.
- Manual reservation terms (#357): `confirmOrder` needs `ConfirmOrder`, `extendOrderReservation` needs `UpdateOrder`, `resendReservationTermRequest` the right of the request's kind; all resolve the order through the caller's scope. Who approves a term is decided by the approvals service, never by a local role limit.
- Manager dashboard KPI tiles (#263) are counts over the scoped lists themselves (`visibleOrders` with the tile's filter, `counterpartySummary`, `unassignedCounterpartyCount` on `CounterpartyService`'s visibility scope), so a count always equals the length of the list of the same scope. The customers CSV export is built in the browser from the already scoped `counterparties` page; there is no server-side export endpoint. Product search (`search`) carries catalog data only, no counterparty rows. Pinned by `access/dashboard/dashboard-kpi.test.ts`.
- Order-derived aggregates (`visibleOrdersAmount`, `lastOrderDates`, `visibleOrdersCounts`) follow the order scope, not the counterparty scope: an order serviced at another branch counts for its caller, and its counterparty id is returned. Pinned by `access/order/order-aggregates.test.ts` and `access/order/order-view-counts.test.ts`.
- Staff broadcast notifications (#263) about an order carry `Notification.orderId`; the `notifications` list, `markNotificationRead`/`resolveNotification` and the `notificationReceived` stream show such a broadcast only to an administrator who sees that order (`OrderVisibilityService.visibleIdsSql`/`visibleIds`; scope `all` sees all). Every order broadcast source type also needs `ReadOrder`. The `notificationReceived` stream fixes the caller's identity at subscribe time (a role or branch change applies on reconnect) and runs one order-scope query per order broadcast event; an order is part of the dedupe key, so notices about two orders never merge. A payment-reconciliation broadcast takes its proforma's order and counterparty (`Notification.counterpartyId`, #276). The order governs a row that has one; otherwise the counterparty does (`CounterpartyService.visibleIdsSql`/`visibleIdsAmong`, same rule in the list, the stream and by-id actions, team included). A payment-reconciliation row with neither reference (no proforma, or a row created before #276 whose proforma is gone) fails closed: only a caller whose counterparty scope is `all` sees or acts on it; the counterparty is part of the dedupe key. Pinned by `access/notification/notification-visibility.test.ts` and `payment-notification-visibility.test.ts`.
- `createClientNotification` (#348, Shop `Permission.Owner`, Admin `Permission.Authenticated`) stores a popup for the caller only: the recipient comes from `NotificationRecipientService` (`ctx.activeUserId`), the input has no recipient field, and a caller with no customer/administrator identity gets `ForbiddenError`. The row is a plain own row (`sourceType = 'client'`, no order, no broadcast), so the list, `markNotificationRead`, `resolveNotification` and the stream treat it like any other own notification. Dedupe and the per-user rate limit are keyed by recipient and run under a per-recipient advisory lock. Pinned by `client-notification.int.test.ts` (another user and a same-id administrator see none).
- `notificationRetentionRules` and `updateNotificationRetentionRule` (#348) are global settings with no row scope: native `ReadSettings` / `UpdateSettings`, no custom permission. Input is validated (whole days 1 to 3650, default rule cannot be cleared). Pinned by `notification-retention-rule.resolver.test.ts`.
- Payment term requests (#263): `creditTermExtensionRequests` and `creditTermExtensionRequestList` apply the counterparty scope (`CounterpartyService.visibleErpIdsSql`) to the requests, and are gated by `RequestCreditTermApproval` (manager, department-head, general-director). `requestPriceAdjustment` and `requestCreditTermExtension` answer an order/counterparty outside the caller's scope like a missing one, and the order line must belong to the order. Pinned by `access/approval/credit-term-visibility.test.ts`.
- Document PDFs (#263) are never Vendure assets: they live as private objects (`document-pdfs/<uuid>.pdf` in the private files bucket) named by document uuid and are served only by `GET /document-pdf/<uuid>` (`DocumentPdfAccessService`). Staff need the counterparty visible through `CounterpartyService.findOneVisible`; any other session only its own counterparty; guest, hidden and missing all get the same 404. `Document.pdfUrl` carries that path, and the endpoint serves exactly the documents it exposes (generated and ready; a missing file of an old ready document is rendered on first download). A staff role without ReadCustomer/ReadCounterparty takes the customer path and gets 404.

## Who sees which ERP discount

Admin `discountSetups` / `discountSetupCounts` (`price-entry`, `Permission.ReadCatalog`) list the ERP discount setup documents (`DiscountSetup`). Scope is the counterparty visibility scope (`CounterpartyService.visibleErpIdsSql`, never re-implemented):

1. An **active** setup that applies to everyone is visible to every role holding the read permission: it has no recipient rows, or a recipient row with an empty counterparty.
2. A setup naming several counterparties is visible when at least one of them is visible to the caller. The caller gets only the recipient names inside the own scope (`counterparties`) plus the total `recipientCount`; a name outside the scope is never read or returned. A setup naming only hidden counterparties is invisible.
3. The director-level scope (`all`) sees every setup.
4. An inactive setup (cancelled, or stored with an inactive reason) keeps no recipients (`DiscountSetupService`), so a missing recipient list never means "everyone" for it: only scope `all` sees one without rows, and `recipientCount` 0 on an inactive row means "not stored", not "all customers".

A setup bound to a price type the caller cannot see (`PriceTypeAccessService.allowedCodes`) is neither listed nor counted. Pinned by `discount-setup-list.int.test.ts` and `access/discount-setup`.

`flatDiscountReport` (`price-entry`, `Permission.ReadCatalog` plus `seesClientNames`, else `ForbiddenError`) reads the same recipient rows through the same visibility scope, so only the visible counterparties and their last order dates are returned; partner id, number and name only with `seesPartners` (`ReadPartners`), otherwise every counterparty falls under the one nameless group and a partner filter is refused; a partner without a visible counterparty is absent and the counts cover the visible ones only. Pinned by `flat-discount-report.int.test.ts` and `access/discount-setup/flat-discount-report-visibility.test.ts`.

### The reporting team is part of the scope, the clause names read or write (#522)

The team is a property of the person, never of the request. `AccessScope.teamManagerIds` is loaded for every
department-kind scope (bounded by the 5000 ceiling, one memoized load per request and resource); the old request
sniffing (`isReadRequest`, `withTeam` on the resolvers) is gone. A team over the ceiling sets `teamTooLarge` and a
clause that asks for the team throws `QueryTooLargeError`; it never narrows silently.

What changed is where the read/write difference lives: in the clause each gate applies.
`managerClause(scope, alias, param, withTeam)` defaults to `withTeam = false` (fail closed). A list, card, count,
picker or other read passes `true`; every lookup that precedes a write on a customer, order or document keeps the
default. Order lookups: `buildReadableOrdersQuery` (reads) versus `buildVisibleOrdersQuery` (default, writes);
customer lookups: `findOneVisible(ctx, id, true)` for reads. A read inside a mutation that reads back what it wrote
(partner create, site link, territory member fill) passes `true` and so sees the same rows as the list.
`assertCounterpartyWritable` never reads the team. Read helpers a new reader uses: `buildReadableOrdersQuery`, `readableIds`,
`visibleOrderPredicate(.., true)`, `visibleIdsAmong(.., true)`, `findOneVisible(.., true)`, `visibleFilteredQb(.., true)`,
`visibleIdsSql/visibleErpIdsSql/visibleErpIds(.., true)`, `applyCounterpartyVisibilityScope(.., true)`; the team load is
memoized per request and administrator, and a partner scope with a too large team refuses instead of narrowing (reads and writes alike: a head with a team over
5000 cannot edit even own partners until the ceiling is raised). Guards: `team-write-lookup-guard.test.ts` lists the write
lookups and fails if one asks for the team; the `counterparty-team-visibility` and `order-scope-join` integration
tests prove the default lookup does not find a subordinate's customer or order in a query, a mutation or a job.

Still on their own loaders (next step of #522): `partner-scope.service.ts`, `team-administrator.service.ts`,
`settlement/src/manager-card.service.ts`, `territories/src/territory-scope.service.ts`,
`sales-planning/src/sales-plan-scope.service.ts`, `analytics/src/order-analytics/order-analytics-scope.service.ts`,
`rebate/src/rebate-client-application.ts`, `territories/src/fading/fading-team-filter.ts`. The scope kind named
`department` still gates on the branch; `departmentId` still decides in `team-directory.service.ts` (name visibility)
and `territory-unassigned-feed.service.ts` (unassigned feed).

Open, unchanged by this step: the partner owner is not part of the counterparty scope
(`applyOwnCounterpartyFilter` and `managerClause`, owner SQL in `shared/src/partner-owner-sql.ts`). The owner of a
partner whose counterparty has no assigned manager cannot start an acting session, place orders for it or attach a
signed document to its contract (`acting-session.service.ts`, `contract-file.service.ts`); each such place needs its own
owner clause.

## Layer 4: field-level redaction

**Rule: a field that must never reach a role (e.g. the purchase or floor price) is protected
declaratively where possible, and always deny-by-default: nothing is returned, neither the value
nor the type code, unless a rule grants it.**

### Price type visibility (#235)

`PriceType.visibility` is a DB attribute with two classes: `customer` (types a customer can buy
at and a manager can assign) and `confidential` (purchase price, floor, any internal price). Every
type is `confidential` until a data step classifies the customer set
(`infrastructure/scripts/price-type-visibility.sql`, see `docs/pricing.md`).

`PriceTypeAccessService` (plugin-access-control) is the single decision for every admin path.
Effective access is the union of:

1. Branch allow-list: `BranchSettings.visiblePriceTypeIds` plus the branch default type, customer
   types only. A `null` list grants nothing beyond the default; an actor without a branch gets nothing.
2. `ReadAllCustomerPriceTypes`: customer types of every branch.
3. `ReadConfidentialPriceTypes`: confidential types (replaces `ReadFloorPrice`). A branch rule
   never grants a confidential type, and neither does a customer context.

Context: a customer's own type is shown in that customer's/counterparty's context even outside the
branch list, as long as it is a `customer` type. Derived values (floor, markup, margin, profit)
need `ReadConfidentialPriceTypes`; a derived value is never more accessible than its source. The special terms payback
growth (`specialTermsPayback`) is such a value: it needs `ReadAnalytics` and `ReadConfidentialPriceTypes`, both checked.

Consumers (admin API): `priceTypeCodes`, `priceTypes`, `priceEntriesForVariants`,
`upsertPriceEntry`/`bulkUpsertPriceEntries`, `discountRules` and its upserts, `discountRegistryPage`,
`expiringDiscountGrants`, `discountGrantsForCounterparty`, `requestDiscountGrant`,
`Customer.priceType`, `Counterparty.priceType` (null without access), `upsertCounterparty`,
`RetroBonusRule.priceTypeErpId` (null without access), admin catalog search pricing
(`SearchPriceTypeService`), `floorPrice`/`floorPricesForVariants` (`ReadConfidentialPriceTypes`).
A hidden or unknown code returns `ForbiddenError`; a list simply omits the type. The floor check
runs regardless of the viewer's rights and its findings never carry the number.

Storefront: a customer only ever gets the price of their own type (partner type, else the
branch default); a purchase type is never resolved for a customer. No shop query exposes another
type. `price-type-schema-guard.test.ts` fails on any new price-bearing GraphQL field that is not
classified in its inventory. Reserved for a purchasing portal: a product-range scope on top of
these permissions.

Preferred mechanism — `requiresPermission` on the `CustomFieldConfig`:

```typescript
customFields: {
  PriceType: [
    {
      name: 'floorPrice',
      type: 'float',
      requiresPermission: [CustomPermission.ReadConfidentialPriceTypes.Permission],
    },
  ],
}
```

For a role without `ReadConfidentialPriceTypes`, the field is absent from the GraphQL schema itself (not
just `null` in the response) — this is stronger than manually omitting the field in a resolver,
because it cannot be accidentally reintroduced by some other resolver reusing the same GraphQL
type.

**When `requiresPermission` does not apply** (a resolver-computed field, not a real
`customField`): fall back to a dedicated, narrowly-scoped resolver gated by `@Allow()`, and never
include that value in any broader/list-query response type. Do not resolve the value into a DTO
that is also used by roles without the permission, even if you intend to strip it later — the
value must never leave the service layer for those roles.

**Verification is mandatory, not optional** — see Testing, "Field-level redaction test" below.
`requiresPermission` behavior must be confirmed against the Vendure version actually in use, not
assumed from documentation.

---

## Layer 5: approval gate

**Rule: "is this action allowed to apply directly, or does it need approval" is decided by a
`manager` check (`docs/checks-and-policies.md`), evaluated by the service before the underlying
change is applied; its policy, not code, says whether the answer is `block`, `warn` or
`require-approval`. The check is the only code that sees the protected threshold value (e.g.
`floorPrice`) — its findings carry a reason, never the threshold, and the client never receives it.**

The manager-action controls (#242), stage-scoped policies of the `manager` subject (the reservation extension limit was removed by #357):

| Code | Stage | Finding when | Default | Per-role data |
| --- | --- | --- | --- | --- |
| `manager.price-adjustment-floor` | `adjust-price` | requested price is below the floor price, or the variant has no floor price | `require-approval`: the price is applied at once and the order-level floor approval (`docs/external-approvals.md`) holds the order; no internal request | none |
| `manager.line-without-customer-price` | `add-line` | the article has no price for the order's customer | `block` (default): the staff add or quote is refused with the same message; `warn`/`info` let an add go on (a quote still needs a price to show). The shop cart is unaffected | none |
| `manager.line-without-organization` | `add-line` | the article has no seller organization | `block` (default): the staff add or quote is refused, because the immediate proforma reissue needs it | none |

### Discount depth (#320, #437)

**Principle (project-wide): the deepest matching percent always wins.** Whenever several rules, rows or limits apply to
the same product, the largest matching percent decides; a narrower scope never cancels a deeper broader one.

A line discount is a promotion adjustment, a rule already inside the line price, or a manual unit price
(`manualUnitPrice`). Two references are used (`LineDiscountService`), percents rounded to 2 decimals:

- **reference price** - the price before commercial rules, from the line's stored price decision
  (`price_decision_trace`, newest automatic row); without a decision, the limit reference below. It drives the Discount
  column, the floor request's `discountPercent` and how far a reduction may raise the price.
- **limit reference** - the price without manual or order-dependent discounts (the line price). A manual-discount limit
  is judged only from it, so a rule discount never counts against the manager's limit.

A price above the reference price is a negative discount (a surcharge) and has **no upper limit**.

**There is no local discount limit.** A manual line discount above the limit of the staff member's management level is
judged by the external approvals service (`discount.above-limit`, `docs/external-approvals.md`): the price is applied at once
and the order is held from the ERP send until the service approves; the limit table lives there. The per-employee
`DiscountLimit` table, `setDiscountLimit`, `removeDiscountLimit`, `discountLimits`, `discountLimitScopeOptions`, the
`ManageDiscountLimits` right and the legacy internal `priceAdjustmentApproval` request type (with its approver eligibility
rule `mayApprovePrice` and the `decidePriceAdjustmentRequest` mutation) are removed; migrations drop the table and the right
from existing roles. `requestPriceAdjustment` opens no internal request.

**The price floor stays a separate boundary.** A request below the floor (or with no known floor) is decided by the external floor approval on the order (#436); no manager can confirm or reserve an order the floor, discount or credit approval has not passed (hard ban); the ban binds the manager, never the customer, who always completes the order (a no-manager order is held until a manager is assigned or the order is changed or cancelled). A manager or an operator (default roles, owner decision, 1.1.138) needs `AdjustPriceWithinLimit` or `RequestPriceAdjustmentApproval` to apply a floor-only price, which the order approval then holds; the operator still edits only orders of its own department and branch. The department head and the other default roles do not hold them by default. Existing environments get both rights on the operator through the 1.1.138 entry of the additive step (a no-op where an admin already set them by hand).

`reduceOrderLineDiscount(orderId, orderLineId, targetUnitPrice)` raises a manual price: it accepts a unit price from the
current effective price up to the reference price (equal = no change) and refuses a lower one. `revertOrderLineDiscount`
drops the manual price and returns the line to the automatic discount; it is **always allowed** (the automatic discount is
the baseline). Both need `AdjustPriceWithinLimit`, run under the order edit locks and guard (`OrderLineEditService.edit`)
and re-check the result after recalculation, so a concurrent edit cannot lower the price. `orderLineDiscounts(orderId)`
returns the discount percent per line (needs `AdjustPriceWithinLimit` and a visible order); the floor is never part of a
finding and never reaches the customer.

`orderLineQuote(orderId, sku)` (the add-position row of the order card) needs `UpdateOrder` like `addOrderLineBySku`, is refused
for an order outside the caller's scope (`OrderVisibilityService`), and refuses an unknown, ambiguous, unpriced or seller-organization-less article with
the same messages as the add. It takes an optional quantity (default 1, a whole number up to the line limit) and returns the customer's unit price for a line
of that quantity (the cart's resolution with the order's tier and promotion rules), the reference price (equal to it) and the
free stock of the branch warehouses; it writes nothing.

Recalculation today: a line with a manual price keeps it (`customer-price-calculation.strategy.ts` returns it and
`OrderDiscountService` skips manual lines), so an automatic discount that appears later does not replace a manual price
until `revertOrderLineDiscount` is called. No machinery was added for that.

The customer never sees a surcharge as a discount: customer documents and the storefront show the final unit price and line
total only (the proforma invoice prints a markup as the final price, `deriveLinePricing` and the cart totals ignore a
`compareAtPrice` at or below the price).

`order.below-floor-price` (#256, `order` subject, stages `pre-reserve` and `on-edit`, default `warn`) is the same floor applied to a placed order's lines (listed price below the floor). It runs for every viewer, its facts carry the SKU and a reason only, never the floor or the price, and a variant without a known floor yields no finding. The per-line mark is accepted as visible to every manager (owner decision): a manager changes the price type, not the price, and cannot probe the floor without the price-adjustment or extra-discount rights. Points: `pre-reserve` runs on the customer's order placement (automatic reserve) and again on the manager's confirmation, always against the current floor; `on-edit` is the manual recompute. Deliberately omitted: re-evaluation when a purchase price or multiplier changes (confirmation re-reads the floor anyway, and a stale mark cannot reach an order with no stored findings), `pre-send-to-erp` (the ERP has its own control) and any hold or approval consequence (a policy change, no approval workflow yet).

An actor with several roles is judged by all of them (`getActorIdentity().roleCodes`) for manager checks; a payment term extension is no manager check any more: the approvals service decides its route (`docs/external-approvals.md`).

`require-approval` at the price stage applies the price and lets the order-level external approval hold the order;
no internal request is opened. `warn`/`info` let the action proceed on the ordinary path (a price is
still applied only with `AdjustPriceWithinLimit`). `block` refuses with `ForbiddenError`.
`require-approval` is offered at the price stage only: a reservation extension has no
approval executor. Extending a reservation takes the order's `reserve-order:<id>` lock before reading
the active reservations, so two extensions add up.

```typescript
@Mutation()
@Allow(CustomPermission.AdjustPriceWithinLimit.Permission,
       CustomPermission.RequestPriceAdjustmentApproval.Permission)
async adjustOrderLinePrice(@Ctx() ctx: RequestContext, @Args() args: AdjustPriceInput) {
  await this.priceAdjustment.decide(ctx, args); // evaluates the manager check, may block
  return this.orderPricingService.applyAdjustment(ctx, args);
}
```

## Security review of acting-as-customer sessions (#327)

Chain reviewed: `startActingSession` (Admin API, `CreateOrder` + counterparty write scope) -> single-use ticket
(256-bit, stored as sha256, 60 s, claimed by one atomic `UPDATE`, carried in the URL fragment and stripped by
`replaceState` before routing) -> `exchangeActingTicket` (bearer session, never a cookie, 4 h) -> `x-acting-session`
requests (cookie dropped, `credentials: omit`) -> `finishActingSession`. Cookie flags, fixation and CSRF do not apply:
the token is never a cookie, a fragment is never sent in `Referer` or logs, the start mutation needs a JSON POST with a
CORS allow-list (`CORS_ALLOWED_ORIGINS`, no `*`), and the ticket is bound to the manager's own session.

| # | Finding | Severity | Outcome |
|---|---|---|---|
| 1 | An acting session could run `endSession`, `endOtherSessions`, `endAllSessions` and so sign the customer out of every real device | High | Fixed: the three refuse an acting session (`ForbiddenError`) |
| 2 | An acting session could call core `updateCustomerPassword`, `requestUpdateCustomerEmailAddress`, `updateCustomerEmailAddress` (the first two need the customer's password, the third an e-mailed token) | Low | Fixed: refused for acting sessions in `ActingMutationLogInterceptor` (`ACTING_REFUSED_MUTATIONS`) |
| 3 | No cap on tickets or open acting sessions per manager or per customer | Medium | Fixed: at most 10 open (unused ticket + live session) per manager, 3 live per customer, enforced under advisory locks `acting-manager:<id>` / `acting-customer:<userId>`; over the cap the oldest open item (ticket or session) of that manager or customer is ended, so a new start or exchange always succeeds and a session left open cannot block its owner; sessions already dead (manager signed out or lost `CreateOrder`) are ended first, so they never take a slot or evict a live one. Options `maxPerManager` / `maxPerCustomer` |
| 4 | Audit trail gaps: ticket log lacked the trading point, nothing logged on finish | Low | Fixed: both logged (never the ticket or token value); mutations were already logged per call |
| 5 | Token in `sessionStorage` is readable by script on the storefront origin | Accepted | An XSS gains the customer's rights for at most 4 h and only while the manager is signed in; a real session cookie is `HttpOnly` and lives longer. Moving the token out of `sessionStorage` is a design change: separate issue if the owner wants it |
| 6 | Ticket exchange has no rate limit | Accepted | 256-bit random ticket, 60 s life, single use: guessing is infeasible; the start side is capped (3) |
| 7 | Manager password change does not end the manager's sessions (and so not their acting sessions) | Accepted | Same behaviour as for every staff session (core); sign-out, deactivation, permission loss and expiry do end acting sessions (`ActingSessionLivenessService`) |
| 8 | Scope or branch change of the manager is not re-checked while a session is open | Accepted | Eligibility is checked at start and again at exchange for the counterparty/portal access; a role losing `CreateOrder` ends the session. Residual window is the 4 h lifetime |
| 10 | Core `updateCustomer` (name, phone, custom fields) and the address mutations stay available in an acting session | Accepted | A manager fixes the customer's contact details on their behalf; owner confirmed. They hold no credentials; account security (password, e-mail, sessions, 2FA) is refused |
| 11 | At the customer cap the oldest acting session of any manager for that customer is ended, so manager B's 4th start can end manager A's live session (and they can alternate) | Accepted | Owner decision (evict oldest); only the `Acting cap reached` log line shows it |
| 9 | The customer cannot see that a manager acts as them | Accepted | Deliberate (the acting session is hidden from their list and bulk sign-out, see `docs/vendure-core-divergences.md`); attribution lives on the order (`actingAdministratorId`) and in the log |

Already covered and unchanged: replay and expiry (`ActingTicketService` integration tests), parent-session and
permission liveness, cookie isolation (middleware unit tests), 2FA and new-device-setting changes refused,
`logout` refused, customer-side session list hides acting sessions, cart isolation. The change journal (#323) remains
the long-term mutation trail; until then the `Acting mutation:` log line is the only one.

### Acting for a counterparty without a portal login (#506)

Portal access is the customer's own access to its counterparty; the staff right to order under an ERP-active
counterparty is separate and needs no login. When the counterparty has no portal customer with a live user,
`startActingSession` uses a **technical acting profile**: one customer per counterparty carrying
`counterpartyId` and `portalRole = 'acting_profile'`, with a user that has **no authentication method** (it cannot
sign in or reset a password) and an unreachable address (`acting-<counterpartyId>@acting.invalid`), created under the
lock `acting-profile:<counterpartyId>` by `ActingProfileService`, without `AccountRegistrationEvent` and so without mail.
The session, ticket, caps (per manager and per user, the profile's user is one per counterparty), the acting marker on
the session, orders and the change journal are unchanged; every pricing, scope and ERP rule keeps resolving the counterparty
through the customer's `counterpartyId`. The profile is excluded from every "portal login" read (portal state, activation
readiness, linked-customer lookup, portal users lists, INN duplicate guard, commitment recipients) by
`notActingProfileSql`, so it never counts as portal access. A counterparty with a login keeps using that login and never
gets a profile. If portal access is activated later, the real customer takes over from the next start; earlier staff
orders stay on the profile.

`orderReadiness(counterpartyId, tradingPointId)` (Admin API, `CreateOrder` + counterparty write scope, the same as the start)
returns `{ ready, items { code severity subject } }`; `startActingSession` runs the same service first and refuses with
`ORDER_NOT_READY: <error codes>`. Errors: `counterparty-inactive`, `counterparty-without-erp-id`, `no-usable-contract`
(an active credit-eligible contract, the order contract rule), `contract-without-organization`, `trading-point-invalid`.
Warnings: `missing-inn`, `missing-legal-name`, `missing-legal-address`, `contract-without-price-type`,
`price-type-inactive` (subject: the price type id), `no-partner`, `no-trading-point`. The order-specific credit limit is
not checked here: it depends on the amount and stays a check of the order.

## Testing requirements

Access-control code has its own mandatory test categories, in addition to whatever
AGENTS.md already requires for the plugin overall. **A permission, scope rule, or approval gate
is not done until all of the following exist:**

### 1. Scope resolution unit tests (`AccessScopeService`)

- One test per `AccessScopeKind` (`own`, `department`, `all`) confirming the correct scope is
  returned for a role with that maximum scope.
- A negative test: a role with no matching permission gets the most restrictive scope (`own`),
  never falls through to `all` on an unrecognized role.

### 2. Row-level filtering integration tests (per resource, e.g. `CounterpartyService.findVisible`)

- Positive: an `own`-scoped administrator sees only their assigned records.
- Negative: the same administrator does **not** see another administrator's records — assert the
  excluded record's id is absent from the result, not just that the count is smaller.
- One test per scope kind (`own`/`department`/`all`) against a real Postgres instance (per
  AGENTS.md integration-test rules — no DB mocking).

### 3. Field-level redaction test (mandatory for every `requiresPermission` field)

- Query the field as a role **without** the required permission → assert the field is absent
  from the response **and** from schema introspection for that session, not merely `null`.
- Query the field as a role **with** the permission → assert the value is present and correct.
- This test must exist for `floorPrice` specifically before it ships, and for any future field
  protected the same way — do not assume `requiresPermission` behaves as documented without this
  test passing against the project's actual Vendure version.

### 4. Approval gate tests

- Threshold boundary: request exactly at the limit applies directly; one unit below requires
  approval (or vice versa, per the exact business rule) — off-by-one is the most likely bug here.
- The gate's evaluation must never leak the protected threshold value to the caller — assert the
  mutation response/GraphQL error contains no raw `floorPrice` (or equivalent) under any code
  path, including error messages.

### 5. Where these tests live

- Scope/gate unit tests: `src/__tests__/unit/` in the owning plugin (`access-control` or the
  resource's own plugin, whichever owns `AccessScopeService`/the gate).
- Row-level/field-redaction/concurrency tests: `src/__tests__/integration/` — these require a
  real Postgres instance and, for field redaction, a real GraphQL schema build, per AGENTS.md's
  "no DB mocking" rule for integration tests.
- Run via `make test` / `make test-int` per AGENTS.md — never `pnpm test` directly.

---

## What not to do

- Do not hide a status, reason or hint behind an action permission, and do not hide a forbidden action: show the information
  by scope and disable the action with a note.
- Do not encode scope in a `Permission` name (`ReadOwnX`/`ReadDepartmentX`/`ReadAllX`) — see
  layer 2.
- Do not filter row-level visibility inline in a resolver — it belongs in the service layer via
  `AccessScopeService`.
- Do not duplicate `resolve<Resource>Scope` logic for a resource that inherits visibility from
  another (e.g. documents inheriting counterparty scope) — reuse the owning resource's scope
  resolution.
- Do not rely on a protected field being merely omitted by convention in one resolver — either
  use `requiresPermission` or ensure the value never enters a DTO/type shared with unauthorized
  roles.
- Do not ship a `requiresPermission`-protected field or a new approval gate without the tests in
  "Testing requirements" above — these are as mandatory as the AGENTS.md plugin "definition of
  done".

### Integration health drill-down lists (issue #200)

`integrationInboxIssues` and `integrationOutboxProblems` (paginated, filter/sort whitelisted
server-side, payloads never selected) need `ManageErpIntegration`, like the rest of the health
page. `replayFailedIntegrationInbox` (1 to 100 row ids), `requeueFailedIntegrationOutbox` and
`rebuildSkippedIntegrationOutbox` need `RecoverIntegrationEvents`; the dashboard shows their buttons
only to holders of it.

### Counterparty ERP drift reports (#368)

`counterpartiesDifferingFromErp`, `counterpartiesNotConfirmedByErp` and `counterpartiesWithUnlinkedManagers` need
`ManageErpIntegration` and nothing else. They are deliberately unscoped system reports: `CounterpartyErpDriftService`
applies no visibility scope, the resolver permission is the only gate, so a holder sees every counterparty regardless
of branch or ownership. No default role holds `ManageErpIntegration` (checked in `default-roles.ts`); the superadmin and
roles an administrator grants it explicitly do. The returned `Counterparty` keeps its field-level gating:
`creditLimit` and `creditBalance` are `@ResolveField`s on the type and throw without `ReadCounterpartyCredit`, so a
holder without it gets that field as null plus an error (verified in `counterparty.resolver.ts`, the fields are
nullable). Tests: `apps/server/src/__tests__/access/erp-integration/counterparty-drift.test.ts`.

## Products of hidden categories (customers vs staff)

Customers (Shop API, guests included) never see a product whose category Collection is private;
staff on the Admin API see all of them. A hidden category hides its whole subtree: no `visible` override can un-hide a category that has a hidden ancestor. Design, entry points and limits: `docs/category-hierarchy.md`
"Products of hidden categories". A line added before its category was hidden cannot be raised or checked out by the customer (removal stays allowed). This cart/checkout blocking applies to the shop API only: Admin API orders and staff are never blocked. Tests: `apps/server/src/__tests__/access/category/category-products.test.ts`, `category-cart-lines.test.ts`.
- **Sign-out.** A session opened through the provider is marked by its authentication strategy (`oidc`). The newest ID
  token of the administrator is kept in `oidc_session_token` (one row per administrator, never returned by any API except as
  the `id_token_hint` of that user's own sign-out URL, never logged). `prepareOidcSignOut` (authenticated) returns the
  provider end-session URL (`id_token_hint`, `client_id`, `post_logout_redirect_uri` = `<origin of OIDC_REDIRECT_URI>/login`)
  for such a session and drops the token when no other live provider session of the administrator remains; the portal then
  ends our session as for any sign-out and navigates to that URL. A local session gets `null` and signs out as before. If
  discovery fails or the provider has no end-session endpoint, the answer is `null` and a warning is logged: local sign-out
  is never blocked. Sessions ended by other routes (idle, forced, evicted, expired) get no browser redirect; the hourly
  cleanup removes tokens that no live provider session needs. Known limit: the token is kept per administrator, so
  with two browsers the older session's sign-out may use the newest login's `id_token_hint`, and the provider may end the
  other browser's provider session. Retention: the ID token is stored in plaintext until the last provider session ends
  (a token saved less than 2 minutes ago is kept) or the hourly orphan sweep removes it; acceptable for a logout hint. The
  end-session URL is returned only for an `https` endpoint (`http` only on `localhost`/`127.0.0.1`). The anonymous
  `oidcSignIn` query exposes the provider host and its favicon URL, intentionally.

## Approval tasks of the signed-in user

`myWorkTasks` (`Permission.Authenticated`, admin API) returns the approval tasks of the caller only: the server sends the
caller's own 1C employee id (`Administrator.customFields.erpId`) to the approvals service with the server API key; the query
takes no person argument, an administrator without an id gets an empty list, and no call is made. No provider token is
stored. Pinned by `access/external-approval/work-tasks.test.ts`.

## Staff user administration (#395)

`setAdministratorRoles` (right `ManageAdministratorLifecycle`) replaces a staff user's roles with default roles only, without the actor holding their rights. It refuses the superadmin role, the actor's own account, a superadmin account, unknown roles, an empty list and a user who holds a non-default (custom) role. It runs under a row lock and publishes the same events as the native update, so other instances receive the change. A changed role reaches the user's already open session after the core session cache expires.

`setAdministratorActive` (same right) refuses to deactivate the caller's own account (nobody can lock themselves out) and any superadmin account; reactivation and other accounts are unaffected. It does not go through core `softDelete`, whose role-visibility check would hide every user whose roles the narrow `portal-admin` does not hold; it writes `deletedAt` itself and publishes the same `AdministratorEvent`. The users list reads roles from `Administrator.roleCodes` (same right) for the same reason.

## Default roles by position (#450)

Table `position_role_default` (right `ManageAccessControl`, journaled) holds suggestion rules of two kinds: `position` (exact ERP position id) and `keyword` (a lowercase substring of the position name typed by staff), each with a role code and an integer priority (lower wins). `resolvePositionRole` (one pure function) picks: an exact row first; else the lowest-priority matching keyword rules; equal priority with different roles is `ambiguous` and gives no suggestion; else none.

It is a suggestion only, never an assignment: `pendingErpUsers` and `portalUsers` expose `roleSuggestion` (status, role code and the rule behind it); the portal pre-selects the role in the create-administrator action and marks a user whose role differs. `positionRoleProposal` proposes exact rows (the role held by more than half of the administrators of a position; split positions are conflicts) and keyword candidates (first word of the position names with a role majority) with a coverage preview over all ERP positions. The owner approves rows one by one; the role list is the assignable roles (data), validated on save.

## Partner commitments (#498)

A commitment is a partner-wide figure. Reading needs `ReadPartners`, `ReadCounterparty` and partner visibility (the
account owner chain); a `partner: 'linked'` caller never gets it. Writing needs `ManageContracts`, partner write scope
and an active partner. Saving, activating and cancelling replace the whole tree, so the caller must see and be able to
write every counterparty in it and every linked one; a partially visible tree omits the hidden parts, the totals and
the partner fact (`PartnerCommitmentAccessService`, `docs/contract-ownership.md` "Partner commitments").

