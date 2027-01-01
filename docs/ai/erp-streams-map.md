# Integration Service Kafka streams — status map

Quick-lookup table for every `company.*.events.v1.*` stream Integration Service publishes:
whether mivend consumes it, what it's blocked on, and which mivend entity it targets. Update this
table whenever a stream's status changes — don't leave it stale (a stale row here is worse than no
row, since it actively misleads the next session).

For the narrative history of _why_ the integration is shaped the way it is (Schema Registry
decision, protobuf-only rule, past audits), see `docs/ai/erp-integration-service-decision.md` —
that doc is the chronological log, this one is the current-state lookup. Don't duplicate content
between them; this file links back to the decision log where relevant instead of re-explaining.

Full resilience/wire-format/ownership rules for this boundary: `external-integration-rules` skill
(`.claude/skills/external-integration-rules/SKILL.md`) — includes the **protobuf-only, never
JSON-bridge** rule. For per-stream inbox _throughput_ baselines (rows/min, claim-query cost) —
a different concern from this file's contract-status tracking — see
`docs/ai/erp-inbox-throughput-baseline.md`.

Parent audit: mivend#74 (which topics are unconsumed at all — the origin of every research issue
below).

**Never trust a status/version in this table (or in an old issue comment) as still current
without checking `pnpm view @nlightn22/event-contracts version` (or `make check-event-contracts`; `npm view` reads the project `.npmrc` and returns a false 401)
first (CI fails on any lag behind the latest publish, so a red `check-event-contracts` after an upstream release means "bump the pin", not a defect; whoever sees it red bumps it in a one-line commit) — this file is a snapshot from whenever it was last edited, the real package moves faster.**
Real incident, 2026-09-20: this table (and mivend#104's own comments) said `counterparty`'s
inn/erpGroupLabel/departmentId were still blocked, citing a stale package version — by the time it
was checked, upstream#92/#118/#129 had already shipped them (and a separate creditBalance
stream) several versions ago, on the currently-published `@nlightn22/event-contracts@0.38.0` (this
repo was still pinned to `^0.14.0`). Always re-verify against the actual current `.d.ts`/proto
before implementing or before trusting this table's status column.

---

## Status legend

- ✅ **consumed** — implemented, live in `erp-integration`'s `InboundStream`/handler map.
- 🚧 **needed now, blocked** — real target, real mivend feature, waiting on Integration Service to
  ship something (field, flag, or protobuf formalization).
- 🎨 **needed now, design in progress** — data is available or will be soon, but mivend's own
  entity/schema/business-logic design isn't finished yet (not an upstream blocker).
- 💤 **needed later, no target** — real data, no mivend feature/product decision yet; not asking
  Integration Service for anything until a target exists.
- ⛔ **not needed** — researched and closed; mivend gets the same information another way, or has
  no use for it.

---

## Catalog domain (`erp.<entity>.events.v1`, proto package `company.catalog.events.v1`)

| Stream               | Status                         | Target                                                                                                                                                      | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `category`           | ✅                             | `Category`                                                                                                                                                  | #158. Consumed: `entity_id` (FacetValue code, Collection slug), `version` (inbox out-of-order guard), `name`, `parent_id` (Collection hierarchy: missing parent -> private placeholder Collection filled by the parent's own event, no retry; changed parent -> `CollectionService.move`; absent = top level, a tombstone never re-parents), `is_active`, `is_deleted`. Each category filter is `containsAny` over its whole subtree's FacetValues, refreshed by a periodic recompute (`categoryFiltersRecomputeIntervalMs`, default 1h). Deferred: `event_id`/`occurred_at`/`updated_at` (envelope-only). Contract has no `is_folder`. Children of a deleted/not-yet-synced parent are hidden with it (`feedHidden` custom field). Design record: `docs/category-hierarchy.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `product`            | ✅                             | `Product`/`ProductVariant`                                                                                                                                  | `defaultSalesUnitId` is a soft link to `unit` (see that row); VAT code without a default category stays a retry (config case). Stored as ERP data (#254): `storageUnitId` -> `Product.customFields.erpStorageUnitId` (unit of the stock balances, join key to `UnitRecord`, whose `ratioToBase` is the coefficient used by order check 2; absent clears it), `sourceFields` -> `Product.customFields.erpSourceFields` (the whole map as JSON text, ERP-owned; empty clears it). Both readonly, no UI. |
| `price`              | ✅                             | `ProductVariantPriceEntry`                                                                                                                                  | | #297: the entry is keyed by the product ERP id (`productId`) + price type code, so a price is stored before its product arrives and the variant resolves it at read time; rows for products the ERP never sends as products stay stored and unused. #259: a tombstone or `is_active` false/absent deletes the entry for productId + priceTypeId (all readers query the table live). A tombstone for an unknown price type is a noop; an upsert for a price type that has not arrived retries (missing dependency, #96); a later upsert restores a deleted entry. |
| `price-type`         | ✅                             | `PriceType`                                                                                                                                                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `stock`              | ✅                             | stock/reservation                                                                                                                                           |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `storage-location`   | ✅                             | `ProductVariant.customFields.organizationId`; rows in `storage_location_assignment` also keep the ERP `warehouseId` (#237)                                                                                                                | | #259: row key is the envelope `entity_id` (field 3), not `storage_location_id`, which is empty on a tombstone. A tombstone deletes that row and re-elects the winner; an unknown one is a noop and creates nothing. |
| `warehouse`          | ✅                             | `Warehouse`                                                                                                                                                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `organization`       | ✅ (partial)                   | `OrganizationRequisites`                                                                                                                                    | Partial-create only (name+isActive). Full legal requisites (inn/legalAddress/bank/signatory) blocked on **upstream#114** — tracked separately, long-standing. `controlsStock` (#254) -> `OrganizationRequisites.controlsStock` (nullable boolean): absent keeps the stored value ("no information"), only an explicit `false` means the ERP does not control stock for the organization; read by order check 2. |
| `offer`              | 💤 deferred (deliberate no-op) | —                                                                                                                                                           | Issue #62 design point 5 — no Seller/Channel/StockLocation mapping decided.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `stock-organization` | ✅ | `StockOrganization` (ERP-owned, key productId + organizationErpId) | Quantity per product and organization in the product storage unit, no warehouse dimension, negatives kept. A tombstone deletes the row; absent `is_active` = active (optional bool). Soft ERP-id keys, so no dependency retry. Read via `StockOrganizationReadService.getOrganizationStock` (#237). |
| `unit`               | ✅                             | `UnitRecord` (local cache) → `ProductVariant.customFields` (`unitRatioToBase`/`unitWeightKg`/`unitVolumeM3`, plus `defaultSalesUnitId` as the join key back) | mivend#103. Order weight/volume display (client + manager) + branch-conditional packaging enforcement (`BranchSettings.packagesOnly`, `@mivend/plugin-moq`'s `MultiplicityOrderInterceptor`). Join key: `ProductChanged.defaultSalesUnitId` == `UnitChanged.entityId` (confirmed against the contract's own doc comment, not just `(ownerId, code)`), resolved via `UnitLookupService`. Field-by-field: `event_id`/`occurred_at`/`updated_at` envelope-only (no consumer); `entity_id` is the join key itself; `version` drives the inbox's own out-of-order guard, not read in-handler; `volume_l` carries cubic metres despite its name, stored as m³ unconverted; `owner_id` (optional) stored as-is, informational only (null = shared classifier unit, else = owning product's ERP id); `code`/`name` stored as-is; `ratio_to_base` (plain double, proto3 zero-value) read as `?? 0`, not skipped when absent; `weight_kg`/`volume_l` (optional double) consumed when present, real absence otherwise; `width_mm`/`height_mm`/`length_mm` NOT consumed (no feature reads dimensions yet); `is_deleted` stored as a flag only, never deletes the row (a deleted-but-still-referenced unit stays resolvable rather than dead-lettering its product). Out-of-order arrival: product-before-unit retries via `MissingDependencyError`; unit-after-product refreshes already-imported variants via `UnitStreamHandler`'s own `defaultSalesUnitId`-keyed lookup (mivend.audit.common finding, fixed). **Soft link from product**: a product whose `defaultSalesUnitId` has no `UnitRecord` yet is saved with the id and null unit fields (reasoned `noop` outcome, no retry); this handler refreshes every variant with that unit id when the unit arrives. Both handlers take the lock `unit:<id>` so a unit arriving mid-import is not missed (test: `unit-product-backfill.int.test.ts`). MoQ does not enforce packaging while the ratio is null. |
| `manufacturer`       | ✅                             | `Manufacturer` (+ `manufacturer` FacetValue)                                                                                                                | mivend#164. Authoritative name source for the catalog Manufacturer facet; ProductChanged still creates a nameless stub so references resolve first. `entity_id` == `ProductChanged.manufacturer_id`; `name` consumed (empty skipped); `is_active`/`is_deleted` consumed into `Manufacturer.isActive` (absent is_active = inactive; a deactivated manufacturer keeps its name); `parent_id` not consumed. Unnamed manufacturers are hidden from the facet response.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `region` | ✅ | `RegionRecord` (reference cache) | event-contracts 0.50.1, `erp.region.events.v1`. `entity_id` = `CounterpartyChanged.region_id`. Consumed: name, code, optional region_code/address_code/parent_id (soft link, no FK), is_active, is_deleted (tombstone keeps the row). Optional fields omitted = null (full snapshot, latest wins via inbox version guard). Missing name/code skipped. |
| `legal-form` | ✅ | `LegalFormRecord` (reference cache) | event-contracts 0.50.1, `erp.legal-form.events.v1`. `entity_id` = `CounterpartyChanged.legal_form_id`. Consumed: name (abbreviation), code, optional full_name, is_active, is_deleted (tombstone keeps the row). |
| `counterparty-contact` | ✅ | `CounterpartyContactErp` (`counterparty_contact_erp`, ERP-owned mirror, #254) | `erp.counterparty-contact.events.v1`. Stored as sent: name, position, phone, email, isActive, isDeleted, `contactInfos` as untouched JSON text. Soft link: `counterpartyId` (plain ERP id, no FK; an unknown counterparty never blocks or retries; the person link is added when the counterparty arrives). A named event is full state; a tombstone only sets `isDeleted`/inactive and keeps the values. Also applied (#332): an ERP-backed `contact_person` (by `erpId`, linked through `counterparty_contact_person`, added on the counterparty's arrival if it was unknown) with its channels from `contactInfos`. |
| `counterparty-group` | ✅ | `CounterpartyGroupErp` (`counterparty_group_erp`) | `erp.counterparty-group.events.v1`. name, isActive, isDeleted; soft link `parentId`. Same tombstone and full-state rules. |
| `employee-manager` | ✅ | `EmployeeManager` (`employee_manager`) | `erp.employee-manager.events.v1`, a oneof envelope (`changed`). One row per ERP user: `managerUserIds` point UP to the direct managers (invert for head to subordinates), `absenceReason` when the list is empty, department and position ids, `validFrom`, version guard on `sourceVersion`, tombstone sets the flags. Deferred, nothing reads them yet: individualId, organizationStructureId, sourceKind, sourceDocumentId, validTo, managersNarrowedByDepartment, userEmail, names. Feeds the reporting hierarchy (#445). |
| `product-group` | ✅ | `ProductGroupErp` (`product_group_erp`) | `erp.product-group.events.v1`. name, code, isActive, isDeleted; soft link `parentId`. Referenced by `trading_point_erp.productGroupIds`. |
| `point-of-sale-type` | ✅ | `PointOfSaleTypeErp` (`point_of_sale_type_erp`) | `erp.point-of-sale-type.events.v1`. name, code, isActive, isDeleted. Referenced by `trading_point_erp.pointTypeIds`. |
| `individual` | ✅ (#332) | ERP-backed `contact_person` (non-group only) | `erp.individual.events.v1`. Consumed: name, isGroup (groups are ignored), counterpartyId (person linked through `counterparty_contact_person`; an unknown counterparty retries as a missing reference, the event is parked, never lost), contactInfos, isActive, isDeleted. Ignored and dropped before the inbox: every personal or operational field (dates of birth, identity and licence numbers, gender, barcodes, free comment, image, rights and control flags). parentId is not needed. |
| `contact-person` | ✅ (#332) | ERP-backed `contact_person`, no owner | `erp.contact-person.events.v1`. Common catalog, not a counterparty contact. Consumed: name (or last/first/middle name), description (stored as position), contactInfos, isActive, isDeleted. Birth date and reminder fields ignored. |
| `personal-contact` | ✅ (#332) | ERP-backed `contact_person`, no owner | `erp.personal-contact.events.v1`. As `contact-person`. `accessUserId` is not stored: the user stream already replaces the ERP channels of the linked Administrator as a set, so a second writer of that set would flip-flop it. |
| `setting` | ✅ | `SettingErp` (`setting_erp`) | `erp.setting.events.v1`. code, boolValue (absent = null), isDeleted. Base-wide ERP flags. Read: `ignoreOrganizationStockCheckForAll` = true makes order check 2 (`erp.organization-stock`) skip every line (the code is the example given in the contract's own comment; confirm with the ERP side). |
| `bank` | ✅ | `BankRecord` (reference cache) | `erp.bank.events.v1` (in the contract since 0.47, consumed from #188). Consumed: name, bik, optional correspondent_account, is_active (absent = false, project convention), is_deleted (tombstone keeps the row). |
| `bank-account` | ✅ | `BankAccountRecord` (reference cache) | `erp.bank-account.events.v1`. `entity_id` = `CounterpartyChanged.main_bank_account_id`. Consumed: account_number, bank_id (soft link to bank), owner_id + owner_type (soft link to counterparty/organization, indexed), is_active, is_deleted. No FK, no resolution; arrival order undefined. |
| `counterparty` (new fields) | ✅ | `Counterparty` columns | 0.50.1: main_contract_id, full_name, main_bank_account_id, ogrnip, kpp, okpo, legal_type, region_id, legal_form_id stored as-is. Reference ids are soft links (no FK; target may arrive later or never; main_contract_id may point to a contract absent from the contract stream). Omitted = keep stored value, explicit null clears (same as inn/phone). Price type from the main contract is not resolved yet. |
| `contract-file` | consumed | `ContractFileErp` (`contract_file_erp`) -> `ContractFile` of kind `scan` | `ContractFileChanged` (event-contracts 0.128.0), `erp.contract-file.events.v1`, key = file id. Consumed: contractId (= `contract` entity id; unknown contract retries), fileName, sizeBytes (over 20 MB refused), contentHash (SHA-256), mimeType and addedAt (stored; the served type comes from the content: PDF, PNG, JPEG, TIFF), downloadUrl (https only), downloadUrlExpiresAt, isDeleted (removes only the stream's own file), version. Deferred: occurredAt, updatedAt (envelope, nothing reads them); eventId is the inbox dedup key. Expired or refused link leaves the row `failed` until a later event (equal version allowed: producer reseed, kind `contractFile`). |
| `product-photo` | ✅ | `ProductPhoto` (metadata) -> Vendure `Asset`s on the `Product` | mivend#181 (upstream#170). `ProductPhotoChanged`, event-contracts 0.46.0+. One event per file (`entity_id` = file id), `product_id` = `ProductChanged.entity_id`; dedupe by (entity_id, version). Consumed: product_id, content_hash (MD5 of the normalized file, verified after download), mime_type, position (plain int32, absent = 0 = main/featured), download_url (pre-signed, 7 days from publish), download_url_expires_at, is_deleted (tombstone: detach + drop row). Envelope event_id/occurred_at/updated_at not consumed (inbox records them). Product not imported yet -> retryable. Expired/refused link or hash mismatch -> row `failed`; fix by replaying the file id via `POST /api/resync/v1/replay` (`aggregateType: productPhoto`, `sourceSystem: <configured source system>`). Same hash stored once. Replay verified live on staging-integration (2026-10-06): `aggregateType: productPhoto` accepted, response `{aggregateType, results:[{entityId, status, outboxEntryId}]}`, status `replayed_from_business_db` or `not_found`. `sourceSystem` comes from `INTEGRATION_RESYNC_SOURCE_SYSTEM` (required, no default). ERP is the sole owner of product photos: the sync replaces the product's whole asset list; manually added assets are removed on the next sync. Syncs are serialized per product (advisory lock). Backfill on the source side is partial by design. |
| `vat-rate`           | ✅                             | `TaxRate`/`TaxCategory`/`Zone` (auto-create/upsert, replaces manual Vendure tax setup)                                                                      | mivend#141. Consumed: `code` (mapped via the same Cyrillic->Latin table `product.handler.ts` uses, find-or-creates `TaxCategory` if needed — code-keyed, not product-keyed, so this stream doesn't wait on `product`), `percent` (upserts `TaxRate.value` by `(erpVatCode, zone)`; genuinely absent means "auto-registered, not confirmed yet" — never coerced to 0). Deliberately deferred: `event_id`/`occurred_at`/`updated_at` (envelope-only), `zone` beyond confirming today's single "RU"/"Russia" assumption (no multi-zone support until a real second zone exists), `is_deleted` (logged as a warning only — never deletes/disables the `TaxRate`/`TaxCategory`, a human decides whether a VAT code is genuinely retired). See `vat-rate.handler.ts`'s own field-by-field comment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Customers domain (`erp.<entity>.events.v1`, proto package `company.customers.events.v1`)

| Stream                        | Status                                              | Target                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | mivend issue                                                            | upstream issue                                                                                                                                                                                 |
| ----------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `department`                  | ✅ (fixed)                                          | `Department`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | —                                                                       | —                                                                                                                                                                                                     |
| `counterparty`                | ✅ (partial)                                        | `Counterparty` — name/isActive/inn/erpGroupLabel/departmentId/managerId(s)/legalAddress/factualAddress/phone/officialEmail consumed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | #104, #109/#110/#127 (managerId resolution), #131 (address/phone/email) | #92/#118/#131 shipped/live (verified against `@nlightn22/event-contracts@0.39.0`) — `notificationPhone` deliberately deferred (see counterparty.handler.ts's own field accounting), no other gap open Manager (`managerId`/`managerIds[0]`) is a **soft link**: `managerErpId` is always stored; `assignedManagerId` is set when the ERP user is linked to an Administrator, otherwise it stays null, the counterparty is saved without retry (a missing ERP user gives a `noop` outcome with the reason) and `AdministratorLinkedListener` back-fills it when the user links. The manager id may reference a **user group** of the ERP users catalog (groups are never published on `user`), so a null assignment can be permanent, not a race. A missing manager never holds the counterparty or the contracts behind it. |
| `counterparty-credit-balance` | ✅                                                  | `Counterparty.creditBalance` (register-driven, separate from `counterparty` above)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | #104                                                                    | #129 shipped/live                                                                                                                                                                                     |
| `contract`                    | ✅                                                  | `Contract` (@mivend/plugin-counterparty) — every field consumed; #50's credit-gate service (`CreditLimitCheckService`) is standalone, not wired into checkout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | #105, #50                                                               | #123/#124 shipped/live, verified against `@nlightn22/event-contracts@0.42.0`                                                                                                                          |
| `user` | ✅ (partial) | `Administrator` enrichment — email/departmentId/fullName/isActive/isDeleted (#109, #119); `positionId` → `erp_user.positionErpId`, linked or not (#251) | #109, #119, #251 | role still not consumed; `contactInfos` (#332) replace the ERP channels of the linked Administrator (`administrator_contact_point`), nothing is stored when no Administrator is linked |
| `position` | ✅ | `ErpPosition` (`erp_position`, @mivend/plugin-access-control); referenced softly by `erp_user.positionErpId` | #117, #120, #251 | — |
| `point-of-sale`               | ✅ (partial)                                        | `TradingPoint` (@mivend/plugin-counterparty)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | #100                                                                    | #121 — shipped/live, verified against `@nlightn22/event-contracts@0.42.0`                                                                                                                             |
| `discount-setup` | consumed (#290) | `DiscountSetup` + recipient/product member tables (plugin-price-entry); one row per ERP setup document, see "Discount and retro-bonus setup documents" | #290, #289 | filter-mode products are evaluated lazily (#296); price groups, bonuses, fixed prices, weekday windows and unknown filter shapes are stored inactive |
| `granted-discount`            | ✅ consumed (#101)                                  | `GrantedDiscount` (plugin-price-entry), read-only shipment-time fact, never feeds price resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | #101                                                                    | #127/#128 resolved — `orderEntityId` shipped in contracts 0.38.0                                                                                                                                      |
| `retro-bonus-setup` | consumed (#290) | `RetroBonusRule` + counterparty/product member tables (plugin-retro-bonus, manager-portal-only, read-only) | #290, #289 | filter-mode lists are evaluated lazily (#296), the counterparty side narrows the display |
| `granted-retro-bonus`         | ✅ consumed (#106)                                  | new `GrantedRetroBonus` (manager-portal-only, pairs with `retro-bonus-setup`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | #106                                                                    | none open (`operation_kind` kept opaque display text, by design)                                                                                                                                      |
| `settlement-document` | consumed (#224) | `plugin-settlement`: `SettlementDocument` -> `SettlementDocumentEntry` -> `SettlementOrderLink` (ERP-owned, minor units); `accounting` (#254) -> `SettlementDocument.accounting` (jsonb, flags as received, null when the document type has none; stored only, nothing filters on it, see "Accounting flags") | #224 | storefront section and acts (#226) pending |
| `settlement-balance` | consumed (#224) | `plugin-settlement`: `SettlementBalance` per (organization, counterparty, contract); `closing_balance` authoritative | #224 | storefront section pending |
| `settlement-document-type` | consumed (#227) | `plugin-settlement`: `SettlementDocumentType` reference (category, `customer_visible`); drives the customer visibility of settlement documents | #227 | none |
| `order-status` | consumed (sp#200) | `plugin-erp-order`: `OrderStatusReference` (code, name, rank, terminal, customer_visible, description, warehouse_started, shipped, delivered, cancelled, customer_group, is_deleted) = the order status dictionary (event-contracts 0.70.0); every status decision reads these attributes, no status name in code. All 17 fields consumed (event_id/occurred_at/entity_id are transport keys; version guards ordering; updated_at redundant with version) | sp#200 | topic `erp.order-status.events.v1`; mivend-pipeline statuses stay local |
| `promo-rule`                  | ✅                                                  | existing `DiscountRule` (plugin-price-entry) — same table as the facet/price-type threshold rules, extended with `triggerProductErpId`/`triggerQuantity`/`giftProductErpId`/`giftQuantity`/`operationKind` (product decision: not a separate table). Consumed: `entity_id`, `trigger_product_id`, `trigger_quantity`, `gift_product_id`, `gift_quantity`, `percent`, `operation_kind` (mapped to a closed 4-value union), `effective_from`/`effective_to`, `is_active`, `is_deleted`. `effective_to` is an optional timestamp (#282): absent is stored as `validTo = NULL` (open-ended) but never applied, since the promo and order-preload queries keep `validTo >= now`; invalid payloads (missing/bad `effective_from`, bad timestamps, non-finite numbers, missing trigger/gift fields) fail visibly as `NonRetryableInboundError`. Deliberately deferred: `event_id`/`occurred_at`/`updated_at` (envelope-only, no current consumer), `source_document_id` (no current need to trace back to the source ERP document), `warehouse_id` (promo rules applied warehouse-agnostically — no per-warehouse promo concept yet), `min_positions_count` (no current basket-composition rule beyond trigger_quantity). Storefront `CartPromoBanner.vue` UI deliberately not built yet (own confirmation needed — cart banner vs. product page vs. both) | #107                                                                    | none open (`operation_kind` closed via #126)                                                                                                                                                          |

## Orders domain (one topic `erp.order.events.v1`, proto package `company.orders.events.v1`)

| Stream                      | Status | Target                                                                                                                                                                                                                                                                                                                     | mivend issue | upstream issue |
| --------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | --------------------- |
| `order-registration-result` | ✅     | `Order` reservation confirmation                                                                                                                                                                                                                                                                                           | —            | —                     |
| `order-changed`             | ✅     | `Order` live status/reservedQuantity/contractId, and the status facts hasOrder/hasRealization/markedForDeletion/inDelivery/delivered (event-contracts 0.69.0: `status_code` (field 38, optional) is the only status input into our `erpStatus` via the `order-status` reference, the five status facts stay on the contract but are deliberately NOT read (status_code supersedes them, sp#200); `status_code` CANCELLED cancels the local order; `documentNumber` deliberately unconsumed — already stored from order-registration-result) (appliedDiscountAmount/priceTypeId/comment deliberately unconsumed — no current need, see #101; header customerId/organizationId/warehouseId and per-line plain quantity also deliberately unconsumed — redundant with the already-known local Order, no current consumer) | #110, #194 (sp#189) | #123/#125 Line `unit_id` (event-contracts 0.57.0, #214): `reserved_quantity` is in that unit (absent = base), converted to base units via `UnitRecord.ratioToBase` before the reservation comparison; an unknown unit retries as a missing dependency. Stored as ERP data (#254), only when the event carries them, JSON text on readonly `Order` custom fields for both mivend and external orders: `accounting` -> `erpAccounting`; each `linked_documents[].accounting` -> `erpLinkedDocuments` (`[{kind, id, accounting}]`); per-line `shipped_quantity_in_settlements` (line unit) -> `erpShippedInSettlements` (`[{productId, quantity}]`). Either shipped-quantity source (physical or settlements) is acceptable for the customer; the simpler one is used. |
| `order-cancel-result` | ✅ | `Order` answer to `cancel-requested`: `cancelled` -> local cancel, `rejected` -> refusal recorded (`cancelRequestStatus`/`cancelRefusalReason`), staff notified | #194 | `order_uuid` correlation key; `status` drives the outcome; `business_rejection_reason.code/message` stored; `entity_id` inbox key; `event_id`/`occurred_at`/`version`/`updated_at` envelope; `order_entity_id` deferred (already stored from the registration result); `is_deleted` tombstone skipped |
| `customer-claim` | consumed (#254) | `plugin-erp-order`: `customer_claim_erp` + `customer_claim_goods_line_erp` + `customer_claim_service_line_erp`, stored as received (money in minor units, nested refs as jsonb); soft ERP-id links `orderId`, `counterpartyId`, `contractId`, `organizationId` (line `orderId`, `saleDocumentId`); `is_deleted` sets `isDeleted`, lines are replaced as a whole by a newer version; own topic `erp.customer-claim.events.v1` (name assumed) | #254 | manager list page (#333) |
| `sales-correction` | consumed (#254) | `plugin-erp-order`: `sales_correction_erp` + goods/service line tables; set components, serial numbers, package barcodes and traceability stay jsonb lists on the header; soft links `orderId`, `counterpartyId`, `contractId`, `organizationId`; same tombstone and replace rules; topic `erp.sales-correction.events.v1` (name assumed) | #254 | manager list page (#333) |
| `order-correction` | consumed (#254) | `plugin-erp-order`: `order_correction_erp` + goods/service/container line tables; soft links `orderId`, `counterpartyId`, `organizationId`; same tombstone and replace rules; topic `erp.order-correction.events.v1` (name assumed) | #254 | manager list page (#333) |
| `order-change-result` | consumed (#254) | `plugin-erp-order`: `order_change_result_erp`, history only (status, `requestId`, soft `orderId`, rejection code and message); arrives on the order events topic (`change-result`); mivend sends no change commands, nothing acts on it | #254 | none |
| `rebate-settlement` | consumed | `plugin-rebate`: `rebate_settlement.erpTransferStatus`/`erpId` through `RebateTransferStatusService`; JSON union on `erp.rebate-settlement.events.v1` (own topic, not protobuf), entity = `settlementUuid`, inbox key `eventId`; stale or repeated fact is a noop | #484 | `type`, `settlementUuid`, `version`, `reason`/`detail`, `erpDocumentId`/`erpDocumentNumber` used; `occurredAt`, `erpDocumentDate` stored in the inbox only |
| sales documents (#394) | consumed | `plugin-erp-order`: one generic mirror `erp_sales_document` + `erp_sales_document_line` (kind = stream name) for `goods-and-services-sale`, `customer-goods-return`, `customer-order-closing`, `customer-proforma-invoice`, `issued-vat-invoice`, `incoming-payment-order`, `cash-receipt-order`, `customer-card-payment`, `debt-correction`, `warehouse-order`, `tl-warehouse-work-result`; topics `erp.<kind>.events.v1` (event-contracts 0.94.0+, pinned 0.99.0); own inbox lane `erp-integration-inbox-sales-documents`; not reconciled (no upstream summary); replay by camelCase kind. Feed the order card for 4 kinds, see `docs/ai/erp-sales-documents-map.md` | #394 | manager lists and per-order payment/VAT views deferred |
| `power-of-attorney` | stored with `contract` (#254) | not a stream: a nested message of `contract`. `plugin-counterparty`: `contract_power_of_attorney_erp` (scan id, validity, number, holder, 1C row id) per contract ERP id, replaced as a whole on each named contract event; a contract tombstone only flags the rows | #254, #333 | read-only list in the manager portal (Documents > Powers of attorney, link on the customer card): number, holder, validity with a computed active/expired status, contract, customer, scan indicator and scan id only (the scan file is not in the contract). Rows of a deleted contract are marked and shown only with `ReadDeletedContractPowerOfAttorney`. Customer-facing page (optionally linked to a trading point) later |

---

## Cleared vs not sent (#259)

Decoding is `toJson(fromBinary(...))`: an unset `optional` field has no key, a set one is emitted even when `''`;
null never appears. So absent and `''` are both possible encodings of "cleared" and the handler cannot tell
them apart. The integration service re-publishes the whole entity, so on a **named** event (name present,
not a tombstone) one rule applies per stream; a tombstone (no name) never touches field values.
Confirmed by the integration service owner (2026-10-21, from its outbox): every event is full state, never partial;
a cleared field arrives as an absent key (one product has a literal `''`), so both mean cleared. A tombstone has an
empty body (price: no productId/priceTypeId; storage-location: no productId/storageLocationId); identity is only the
envelope `entity_id` = Kafka key (`productId:priceTypeId`, `productId:warehouseId:priority`), identical to the upsert's.

| Stream | Cleared fields (absent or empty = clear) | Kept as before (absent = keep) |
| --- | --- | --- |
| `counterparty` | legalAddress, factualAddress, phone, officialEmail | inn, group, department, manager, ERP reference ids |
| `point-of-sale` | address, latitude, longitude, contactPhone (the existing primary contact's phone) | name, counterparty, active flag |
| `organization` | phone | legal requisites (inn, kpp, ogrn, address, bank): proforma invoices need them, an empty one never wipes; signatory list (an empty list keeps it) |
| `product` | manufacturerPartNumber, fullName, `erpCreatedAt` (`source_fields["ДатаСоздания"]` date value only, other kinds ignored; absent clears it; defines "new" as `COALESCE(erpCreatedAt, createdAt)` for the New arrivals widget, #298); barcodes, characteristics, manufacturer codes were already full-replace | manufacturer reference |
| contact person | `counterparty_contact_erp` mirror plus an ERP-backed `ContactPerson` row (#332); trading point contacts stay manual | n/a |

## Non-trivial design decisions (so they don't need re-explaining next session)

### Per-contract credit limits — "facility + sublimits" model (issue #50)

World-practice research (SAP FSCM credit account hierarchy, Oracle Receivables party hierarchy,
banking facility/tranche practice) → **decided model, deliberately not a copy of ERP's own
mechanism** (ERP is a data source only):

- `Counterparty.creditLimit`/`creditBalance` stay the master/aggregate ceiling — unchanged,
  always checked, for every contract regardless of mode.
- A `Contract` gets an **individual cap** only when ERP's explicit `КонтролироватьПоДоговору`
  flag is true (not inferred from `credit_limit` merely being present — that was tried and
  explicitly retracted). When true: that contract's own current balance is checked against its
  own `creditLimit`, **usage-based** (not reserved/carved-out capacity — declared sub-limits can
  nominally sum to more than the master, only actual current usage is checked against it).
- Two independent checks per order: (1) the specific contract's own cap, if it has one; (2) the
  counterparty's aggregate cap, always.
- Order→contract attribution needs `contractId` on the order stream — shipped/live
  (upstream#123, carried on `order-changed`, consumed by mivend#110).
- Transition period: today, with zero per-contract data flowing, behavior is unchanged from
  today's flat single-limit model — the per-contract check only activates itself as real
  `controlledIndividually`/`creditLimit` data arrives per contract, no migration step needed.
- `CreditLimitCheckService` is standalone, not wired into checkout — no `OrderProcess`
  guard/`PaymentMethodEligibilityChecker`/other hook exists anywhere in the codebase, and the
  project owner hasn't decided which one to use. Its per-contract check always returns
  `'undetermined'` until per-contract current-balance tracking exists (no
  `ContractCreditBalanceChanged` stream). Both gaps need their own follow-up issue before #50 is
  closed as done — do not close #50 as complete while either is untracked.

### `contract` field accounting (issue #105)

Verified against `@nlightn22/event-contracts@0.42.0`. `counterpartyId`/`organizationId`/
`priceTypeId`/`contractKind`/`contractType` are always-present raw passthrough, consumed as-is.
`counterpartyId` is resolved to the local `Counterparty.id` before storage, never kept as a raw
erpId. `creditLimit`/`currency`/`paymentKind`/`brandManufacturerId` are plain strings — no
zero-value-omission ambiguity, `'x' in payload` correctly distinguishes "not sent" from "sent as
empty/null." `controlledIndividually` (bool) and `debtDaysLimit`/`paymentDelayDays` (int32) DO
have the same proto3 zero-value-omission ambiguity as `isActive` elsewhere in this plugin — absent
is read as false/null, never "leave unchanged," so a real `true→false`/`N→0` transition from ERP
actually applies instead of leaving a stale value forever (mivend.audit.common finding on the
first pass at this handler). `name` doubles as the deletion-tombstone signal: a tombstone
deactivates an existing row by erpId only (no counterparty lookup, no other field touched) — same
class of bug as the point-of-sale #100 tombstone fix, caught by mivend.audit.common before push.

**Resolved for `creditLimit` (2026-10-07, #188)**: `Counterparty.creditLimit` is now our computed general limit
(credit-limit job), where 0/unset means "deferred payment unavailable", never "unlimited". The
`debtDaysLimit`/`paymentDelayDays` ambiguity below still stands.

**Known residual ambiguity (mivend.audit.common, second pass, non-blocking)**: `debtDaysLimit`/
`paymentDelayDays` now read `null` for both "ERP never set this" and "ERP explicitly set 0" — the
zero-value fix above can't distinguish the two. `creditLimit` stays presence-based (`'x' in
payload`), so an ERP-side reset to `''` won't clear a previously-stored value. Neither matters
today (the credit gate isn't wired in, and the per-contract check is always `'undetermined'`
regardless of these fields — see #150/#151), but **whoever wires #150's gate must not treat a
`null`/stale `debtDaysLimit`/`paymentDelayDays`/`creditLimit` as "no limit" or "unrestricted"** —
resolve the real presence-vs-zero distinction for these fields as part of that work, not assume
the current storage shape is enforcement-ready as-is.

### Discount and retro-bonus setup documents (#290, #289)

The per-register-row streams `discount-rule` and `retro-bonus-rule` are gone (event-contracts 0.78.0 / 0.82.0, topics
deleted by the Integration Service). The ERP now sends **one event per setup document**: `discount-setup`
(`DiscountSetupChanged`, topic `erp.discount-setup.events.v1`) and `retro-bonus-setup` (`RetroBonusSetupChanged`,
topic `erp.retro-bonus-setup.events.v1`). Key = document uuid, `version` strictly grows, a newer version is a full
replace, a tombstone (`is_deleted`) comes from deletion mark, unposting, or posting of a "cancel discounts" document.
The old rows cannot convert into documents: the migration drops them and the ERP re-delivers the documents.

**Storage** (plugin-price-entry / plugin-retro-bonus): one header row per document (`discount_setup`, `retro_bonus_rule`,
`erpId` = document uuid) plus member tables replaced as a unit under the document's advisory lock
(`discount_setup_recipient`, `discount_setup_product`, `retro_bonus_rule_counterparty`, `retro_bonus_rule_product`).
No arrays, no foreign keys, arrival order does not matter. A newer version with **equal content** (sha-256 over the
header and the sorted lists) only bumps the stored version; lists are not rewritten. An older or equal version is a
noop; a tombstone or `is_active=false` deactivates and keeps the newest version seen, so only a strictly newer version
reactivates. The "all" flags win over the lists and no list rows are kept behind them.

**Discount semantics** (read path `DiscountSetupRulesService`, called from `PriceResolutionService.resolve`): the
counterparty (a `recipients` row, empty = any), the contract (order only) and the price type
(`price_type_id`, when set the customer's effective price type must match; a markup is relative to a price type) are
mandatory matches. Overlapping setups never stack: the highest percent wins, a negative percent (markup) competes by
max. `condition` is the ERP enum value name; what it measures comes from the `discount_condition_kind` table
(`erpName` -> `quantity` | `amount` | `unconditional`, seeded at boot with the three names that carry a threshold or no condition, an unknown name never
matches, an empty one is unconditional). A quantity threshold sums the order quantity over the products of the setup's
list (all lines for an "all products" setup); an amount threshold is the whole document amount (kopecks vs currency units).
Catalog prices (no order) include only unconditional or threshold-0 setups of the counterparty itself.

**Not applied, stored inactive with a reason** (`inactiveReason`; the inbox row settles as a noop naming it):
no header percent (price groups, bonus lines, fixed-price rules: the ERP's zero-percent plus price shape), a numeric
`price_number`, a reference condition (`condition_ref_id`: payment kind, discount card), weekday windows
(`by_weekdays`/`weekday_windows`), any non-default `markup_type_id`, `common_time_*`,
`pseudo`, price groups, bonus lines, set components or product-line attributes, an unknown `condition` name (reason
`unknown condition <name>`), an `operation_kind` missing from `discount_operation_kind` (`unsupported operation <name>`), no recipients (`no-recipients`), and a dynamic product filter mivend cannot evaluate (`unknown-filter-field`, `unknown-comparison`, `unknown-value-type`, `invalid-values`, `empty-filter`; the evaluable set is in `docs/pricing.md` "Filter-mode documents"). `limit_percent` is stored, deliberately not applied (a per-unit amount cap, 0 = unlimited; see `docs/pricing.md`).

**Field accounting, `DiscountSetupChanged` (0.82.0).** Consumed: `entity_id`, `version`, `document_number`,
`effective_from`/`effective_to`, `is_active`, `is_deleted`, `condition`, `condition_number`, `percent`, `limit_percent`
(stored), `price_type_id`, `all_products`, `product_mode`, `product_filter` (normalised into term rows, evaluated lazily), `product_ids` and `product_lines`
(their product ids), `recipients` (counterparty and contract; warehouse rows skipped). Read only to reject the document
(stored inactive): `price_number`, `condition_ref_id`, `by_weekdays`, a missing `percent`, and the non-default attributes
listed above. Deferred, no mivend feature
reads them yet: `document_date`, 
`discount_kind` (not checked: the contract gives no meaning for it and no fixture sets it; open question for the Integration Service, together with whether an empty `recipients` list means everyone, stored inactive as `no-recipients` until then), `allow_exceeding_limit_price` (the rejected attributes above are read only to reject),
`responsible_id`, `comment`, `common_time_from`/`common_time_to`/`weekday_windows` (a weekday setup is not applied),
`price_groups`/`bonus_lines`/`set_components` (no header percent), `source_fields` (a copy of the header). Envelope only:
`event_id`, `occurred_at`, `updated_at`.

**Field accounting, `RetroBonusSetupChanged` (0.82.0).** Consumed: `entity_id`, `version`, `document_number`, `percent`,
`condition_amount`, `condition_quantity`, `is_instant`, `accrual_period`, `accrual_day_number`, `accrual_kind` (empty for
legacy documents), `price_type_id`, `organization_id`, `recipient_counterparty_id`, `recipient_contract_id`,
`effective_from`/`effective_to`, `is_active`, `is_deleted`, `all_counterparties`, `all_products`, `counterparty_mode`,
`product_mode`, `counterparty_filter` and `product_filter` (normalised into term rows; the product side is validated, the counterparty side narrows the display), `counterparty_ids`, `product_ids`.
Deferred, no mivend feature reads them: `document_date`, `department_id`, `purpose`, `responsible_id`, `comment`,
`source_fields`. Envelope only: `event_id`, `occurred_at`, `updated_at`.

Retro bonus is display only (manager portal, query
`retroBonusRules`): shown for a counterparty by list membership, recipient or the all flag, narrowed by contract.

**Fixed-price rules (known limitation, future work)**: a "price instead of a discount" document is stored inactive and
ignored. **Markup (#283)**: a negative `percent` is applied for real, `price * (1 - percent/100)`, competes by max, and
is never shown as a discount or markup. Orders: `OrderDiscountService` keeps a signed per-unit state and
`orderDiscountAction` returns a positive item adjustment. Sign of `percent` follows the old register semantics
(positive discount, negative markup); a non-default `markup_type_id` stores the document inactive.

**Open questions for the Integration Service / owner**: whether `markup_type_id` (ERP discount-or-markup type) can flip the
sign of a positive percent; the real enum value names of `condition` (assumed the ERP programmatic names); how many
documents use a dynamic filter in production (answered by #296: 514 of 518 discounts, all retro-bonuses). 

### Batched apply per handler (#431)

`BatchInboundStreamHandler.applyBatch` (`integration-inbox-batch.ts`, chunks of `BATCH_TX_MAX_ROWS`) is implemented by the
handlers below; every other handler stays row-by-row through `apply`. A throw in a batch rolls it back and the rows
fall back to `apply`, so a missing dependency still retries per row. The fallback replays the whole chunk (up to 200
rows), so while the status dictionary lacks a code the work doubles for chunks that contain it.

Advisory locks per batch transaction: one inbox-entity lock per row, plus for `order-state` one order-event-version lock per
distinct order and one external-order lock per applied external order, so up to about 600 per 200-row chunk. Postgres
holds `max_locks_per_transaction` x `max_connections` entries (64 x 100 by default) for all transactions together; keep
concurrent batch lanes few and revisit the chunk size if the lock table gets close.

| Stream handler | Batch | Why |
| --- | --- | --- |
| `order-state` | yes | One read of stored orders and versions, one dictionary read, one version write per batch; writes per order keep their own locks |
| `price` | yes | Upserts of a chunk are one INSERT; a removal flushes the pending upserts first |
| `stock` | no | Writes go through the platform stock service (deltas, events) per level |
| `order-changed`, `order-registration-result`, `order-cancel-result` | no | Order aggregate writes with their own locks and ERP-dependent routing; order-changed is a candidate once measured |
| `product`, `category`, `storage-location`, `vat-rate`, `warehouse`, `product-photo` | no | Go through Vendure services (events, facets, collections, tax rates) or enqueue jobs per row |
| `counterparty`, `contact-info`, `point-of-sale`, `user`, `organization`, `contract` and the other contact and party handlers | no | Cross-entity linking and enrichment per row; own lane, bounded volume |
| Plain mirror and reference handlers (bank, currency, region, unit, legal-form, settings, price-type, groups and the like) | no | Single-row-per-event with low volume, no measured need |
| Document writers (sales and order corrections, customer claims, settlement documents and balances, granted discounts and bonuses, discount and bonus rules) | no | Candidates for a bulk upsert; each owns its service-level guards, not done in #431 |

An `order-state` event for an order that is not stored ends as a no-op only when the newest processed `order-changed`
row of that order is the retention skip ("deletion-marked order older than the retention window, not created");
any other unknown order keeps retrying.

### Order-time discount confirmation — two lifecycle stages, not one (issues #101/#110)

`OrderChangedLine.appliedDiscountAmount` = live view from the **order document**, can change
while the order is still being edited. `GrantedDiscountChanged` = confirmed fact from the
**shipment document** (`РеализацияТоваровУслуг`), a separate, later stage — same two-stage
pattern already established for reservation confirmation (`order-registration-result`/
`order-changed`'s `reservedQuantity` vs. an eventual shipment-time fact). Both streams needed;
they can legitimately diverge if the order changes between placement and shipment.

**`granted-discount` field accounting (#101)**: `entity_id`→`erpId` (Recorder+LineNumber, per shipment
line); `source_document_id`/`source_counterparty_id`/`product_id`/`discount_rule_recipient_id`/
`discount_amount` (raw ERP currency units, not kopecks) consumed, a malformed required field skips the
event; `order_entity_id`/`discount_document_id`/`condition` (opaque ERP enum text) optional → nullable.
`order_entity_id` is a plain ERP id, NOT a hard Order link and never a missing-dependency retry — a
shipment line may reference an order mivend never had. Not consumed: `event_id`/`occurred_at`/
`updated_at` (envelope). Storefront order page: #156 (see "Granted discounts on the storefront order page"); manager UI #155.

**Known gap, confirmed upstream (upstream#147)**: unposting a shipment sends nothing (no upsert,
no tombstone — an emptied register set never enters the DTO arrays), so the `GrantedDiscount` row stays
stale. A repost re-upserts lines with the same `LineNumber`, but lines whose number disappeared are never
tombstoned. Upstream also leaks the exchange-plan registration for the unposted recorder (possibly the
same root cause as upstream#136). Fix and semantics are up to upstream; the tombstone
is now consumed (see "Granted-fact tombstones").

### Contact information list `contact_infos` (#290, event-contracts 0.82.0)

Added on `counterparty`, `counterparty-contact` and `point-of-sale`: `ContactInfo {type, kind_name,
is_primary, presentation, comment}`, all contact information as a list, data not cleaned (a phone field may hold an
e-mail). **Parsed into `contact_point` rows (#332)**: the three streams replace the ERP-sourced channels of their owner (counterparty, trading point, contact person) as a set; an absent list changes nothing, an explicitly empty one clears the ERP rows, manual rows are never touched; a value is routed by content (an e-mail in a phone field becomes an e-mail), kept as received, and flagged unusable when neither. Also mirrored (#254): `counterparty-contact` and `point-of-sale` store the list as JSON text in `counterparty_contact_erp` / `trading_point_erp` exactly as sent. The old `phone` / `official_email` / `contact_phone` fields are still written as before and are still what portal-access reads (work item 5 of #332 switches that).

#### Streams carrying contacts (#332, event-contracts 0.86.0)

`counterparty`, `point-of-sale`, `counterparty-contact`, `user` (Administrator), `organization` (`organization_contact_point`), `individual`, `contact-person`, `personal-contact` (ERP-backed `contact_person`) all feed `contact_point` through the same set-replace service; an absent list never wipes, an explicit empty list replaces the ERP-sourced set. Personal fields of the three person streams are removed by an allowlist at the Kafka classification step (`personal-data-allowlist.ts`), so they are never stored, logged or replayed from the inbox. Their topics are the `erp.<stream>.events.v1` names.
#### Burst throughput, lanes, re-delivery and scope (#332)

- **Measured throughput.** contact path 2026-11-09: 2000 counterparties x 4 channels, first apply 13-24 rows/s, replay 18-30 rows/s (proxy vs direct connection; per-statement latency 2.5 ms vs 0.55 ms); old counterparty path ~30 rows/s; re-seed of 24k counterparties takes about 15-30 min. Repeat: `CONTACT_BENCH_ROWS=25000 make test-int` and take the `contact path <date>: ...` line from `contact-path-throughput.int.test.ts` (default 2000 rows). The test runs the real path (inbox row, processor, counterparty handler, channel replace, late contact link) on the schema built by the contact-points migration; it is a regression guard that fails below 10 rows/s (about 70% of the slowest measured run), not a target.
- **Lanes.** Counterparty used to share the bulk lane with order-status, settlement documents and catalog streams. Draining a 30k counterparty burst takes about 17-28 min at the measured 18-30 rows/s, and the claim order is by arrival, so order-status rows queued behind it would wait that long. Decision: counterparty, point-of-sale, counterparty-contact, individual, contact-person and personal-contact have their own lane (`INBOX_CONTACT_STREAMS`, task `erp-integration-inbox-contacts`, same wall-clock budget and batch size as the bulk lane). Parked `dependency_missing` rows keep their long backoff and do not block the lane.
- **Already consumed entities.** The inbox dedupes on (stream, sourceEventId), so an offset reset re-delivers nothing. Contact lists reach entities that were consumed before this release by a re-seed or a resume from the ERP side (resync signal for the stream); there is no in-app reapply task. The three person streams are read from the beginning.
- **A failed contact step never loses the master write.** The contact steps of the counterparty, point-of-sale, organization, user, counterparty-contact and person handlers run in a savepoint (`ContactPointService.guarded`); on failure only the contact step is rolled back, the master write commits, and the inbox row stays `processed` with `outcome_reason = 'contact step failed: <message>'` (visible in inbox health). The next event for the entity (or a re-seed) restores the channels, because the replace is a set operation. The count per stream over the last 24 h is `contactFailures24h` (with `lastContactFailure`) in `integrationStreamHealth`; a non-zero count after the release means re-seeding or resuming that stream from the ERP side, or waiting for the next event of the entity.
- **Scope of this release.** Contact lists are stored and parsed only. `counterparty-portal-access.service`, `counterparty-readiness-filter`, manager activation readiness and bulk readiness (the "Missing email (ERP)" places) still read the legacy phone and e-mail fields and are not switched yet (work item 5 of #332 stays open). There is no backfill of the legacy `ContactPerson` phone and e-mail into `contact_point`; only ERP-sourced channels are created.
- **User channels.** The last contact list of a user event is kept on `erp_user.contactInfos` and applied by `AdministratorContactsListener` when the administrator links, so a user event that arrives first is not lost.

### `point-of-sale` field accounting (issue #100)

Verified against `@nlightn22/event-contracts@0.42.0` (upstream#121, current at
implementation time — re-check before trusting this if it's been a while):

- `event_id`/`occurred_at`/`updated_at`: envelope-only, no current consumer (same as every stream).
- `entity_id`: this stream's erpId, read generically by the inbox.
- `name` (plain string): consumed. A deletion tombstone never carries one (same convention as
  organization/counterparty) — no existing row means nothing to create/update, not an error.
- `code` (plain string): NOT consumed — no matching `TradingPoint` field, no current mivend
  feature reads it.
- `counterparty_id` (plain string): consumed — resolved to the local `Counterparty` by erpId. A
  miss is an ordinary cross-stream race (retryable via `MissingDependencyError`), never silently
  skipped.
- `is_active`/`is_deleted` (optional bool): consumed via the same `=== true` explicit read as
  every sibling handler — confirmed empirically (issue #89) that this contract's JSON encoding
  still omits the false zero-value even on a field declared `optional`.
- `address`/`latitude`/`longitude` (optional): consumed when present. `TradingPoint.address` is a
  required column — a brand-new erpId with no address yet is deferred (not created), same rule as
  the null-name tombstone case; an existing row's address only updates when the event carries one.
- `contact_phone` (optional string): consumed, but only ever applied onto an already-existing
  `ContactPerson` — this stream never carries a contact name, and `ContactPerson.name` is
  non-nullable, so a bare `contactPhone` can never fabricate a new contact. REST/portal (which
  does carry a name) must create the contact first.
- `contactName`/`workingHours`: not fields on this message at all — stay REST/portal-only, same as
  before this stream existed.

### Granted-fact tombstones (`granted-discount`, `granted-retro-bonus`)

`is_deleted=true` soft-deletes the row (`isDeleted`, tombstone version kept); only a strictly newer
version revives it. Known narrow edge: a tombstone arriving before any row exists is a no-op, so a
same-version upsert arriving later still creates the row. Every read query over `GrantedDiscount`
must filter `isDeleted = false` (the storefront one, #156, does).

### Granted discounts on the storefront order page (#156)

Owner decision 2026-12-20: the customer may see confirmed granted discounts (our own discounts must be visible;
the ERP shipment ones are mostly of historical value). Tombstones are handled (`isDeleted`, upstream#147 fixed).
UI decisions: shop query `grantedDiscountsForOrder(orderId)` (plugin-price-entry), shown only on the order
detail page as "Discount applied at shipment", grouped by sales invoice (`erp_sales_document`, kind
`goods-and-services-sale`, posted and not deletion-marked or deleted), one row per product with the confirmed
amount in minor units (`discountAmount` x 100, half away from zero, each fact converted then summed, so a product on
two order lines is one row). No condition, rule or label is ever selected or returned (a manual manager discount
reads like any other); no divergence against the order price; no order-card total; the section is hidden
without facts. Scope: the order must belong to the signed-in customer (the core shop `order(id)` rule) and the
fact to the order's counterparty; a foreign or unknown order answers an empty list. Bounded: 500 facts per
order, more fails explicitly (`QUERY_TOO_LARGE`). A manager acting as the customer runs on the customer's own
user (the acting session is created for the customer user), so the section shows there like for the customer.

### Retro bonuses — manager-portal only, decision deferred for storefront

Explicit project-owner decision: retro bonus terms/facts (`retro-bonus-setup`/
`granted-retro-bonus`) show on the manager portal for a specific client (read-only) — **not on
the storefront**, "not all retro bonuses should be customer-visible," that call is for later, do
not build a storefront surface for this without a fresh explicit decision.

### Wire format — protobuf only

Codified in `external-integration-rules` skill: mivend never builds a consumer against a
still-JSON-bridge stream (`jsonMapperOnTopic` on Integration Service's side), only real generated
protobuf. See that skill for the full reasoning; `order-changed` (#110) is the current example
blocked by this rule.

---

## Upstream issue index (this thread)

For quick reference — all filed as part of this research pass, roughly chronological:
#114 (organization legal fields, pre-existing) · #117 (counterparty missing fields) · #118
(counterparty/contract field investigation) · #119/#120 (user email + role/position) · #121
(point-of-sale address/geo) · #122 (contract product scope — wrong question, superseded) · #123
(order stream contractId) · #124 (contract controlledIndividually flag) · #125 (order-changed
protobuf formalization) · #126 (discount/promo/bonus classifier value sets) · #127
(granted-discount vs. appliedDiscountAmount relationship) · #128 (granted-discount orderEntityId).


## Hard vs soft references (classification)

| Kind | Rule | References |
| --- | --- | --- |
| Hard | retry via `MissingDependencyError` | contract -> counterparty; point-of-sale -> counterparty; price -> priceType, variant; stock -> warehouse, stockLocation, variant; product-photo -> product; storage-location -> variant, organization; order lines -> variant (whole message waits) |
| Soft | store the id, never block, resolve later | counterparty -> manager, department, region, legalForm, bankAccount, mainContract; product -> unit; user -> position; price type via main contract |
| Config | keep retry, surface it | product VAT code without a default tax category |

Details and rationale: the `external-integration-rules` skill, section "Cross-entity dependencies".

### ERP-owned mirrors for dictionaries and unread point fields (#254, stage 1)

Same principle as `trading_point_erp` (#328): the handler stores what the ERP sent in an `_erp` table, nothing in
mivend's own records changes, links to other entities are plain ERP-id varchar columns (no foreign key; a missing
target never blocks, retries or dead-letters the event), a tombstone sets `isDeleted` and never deletes, and the
inbox version guard makes it idempotent per ERP id. Lists and `contactInfos` are JSON text, uncleaned. The
`point-of-sale` stream also fills `trading_point_erp`: code, regionId, storageStock, loyalty, area, classification,
hasCompetitors, mainManagerId, bankAccountId, internalTransferPointId, accuracyRadius, productGroupIds, managerIds,
pointTypeIds, salesChannels, contactInfos, isDeleted (all soft ids; a named event is full state, absent clears).
Not replicated to branches and not replayable (no aggregate type known for the replay API); the reconciliation
summary does not cover these streams.

## Accounting flags (management vs accounting)

Owner's decision (no further confirmation with the ERP side needed). `AccountingReflection`
carries the document's "reflect in ..." flags, passed as is; absent means the document type has no such attribute.

- Accounting ("бухгалтерский") reflection concerns the customer: it forms the mutual settlements with the customer,
  and a document not reflected in accounting is never shown to the customer (managers see everything).
- Management ("управленческий") reflection affects stock and reserves for sales documents, write-offs, cash and bank
  account movements and postings internal to settlements.
- For orders it affects nothing material (the contract says 99% of order documents have all flags false).

Today the flags are only stored (`SettlementDocument.accounting`, `Order` custom fields `erpAccounting`,
`erpLinkedDocuments`, and the correction documents' own records). No customer-facing query filters on an accounting
flag (the customer's document list is filtered by the document type's `customerVisible` and category) and no stock
or reserve logic reads the management flag; the one customer-side filter is the order card's line changes (#372): only `reflectedInAccounting = true` counts, absent flags are hidden. Money of `sales-correction` lines is read as VAT-inclusive unless the header says `amountIncludesVat = false` (then the line VAT is added); `customer-claim` is not a line-change source (the ERP re-posts the realization instead), so the order card never counts it (#372).

## Chosen contact for activation and readiness (#332)

Portal activation, the bulk activation review, the readiness filter and the `phone`/`officialEmail` fields of
`Counterparty` read the chosen channel from contact storage: a usable ERP-sourced channel first (primary, then oldest
link); a manual channel only when no usable ERP channel of that type exists, so staff-entered channels cannot redirect
activation while the ERP has one. The legacy `phone`/`officialEmail` columns count only when the counterparty has no
channel of that type at all. SQL: `counterparty-chosen-contact.sql.ts`.

Still on the legacy columns (follow-up): list filter, sort and search on phone/officialEmail
(`counterparty-list-query.ts`, `counterparty-sort.ts`, GraphQL filter inputs) and the proforma invoice HTML builder
(`documents/src/pdf/proforma-invoice-html.builder.ts`).

## event-contracts 0.99.0 (#391)

Full field-by-field map: `docs/ai/event-contracts-099-map.md`. This section overrides the older rows above where they disagree.

| Stream | Topic | Consumed into | Notes |
| --- | --- | --- | --- |
| `order-state` | `erp.order-state.events.v1` (oneof envelope, key = order ERP id) | reserve hand-over, `erpStatus`, `erpPaidAmount`, `erpLinkedDocuments`, `erpShippedInSettlements` | Replaces the same fields of `order-changed`, which now carries only the order document's own data (status, contract, document number, `reserveUntil` kept on `Order.erpReserveUntil`, own accounting flags). Absent value = not computed = nothing written; an unknown order retries. Bulk lane. |
| `currency` | `erp.currency.events.v1` | `currency_record` | Resolves `currencyId` of contract, customer claim and sales correction to the letter code; an id not delivered yet retries. Replayable and reconciled. |
| `contact-info` | `erp.contact-info.events.v1` (oneof envelope, key = owner uuid) | channels of the owner, plus phone, e-mail and a sole address | Contact lane. Owner found by ERP id: counterparty, trading point, organization, ERP user (e-mail links an Administrator), contact person. Unknown owner is parked (`MissingReferenceError`). Not reconciled. |
| `property-values` | `erp.property-values.events.v1` (oneof envelope, key = owner uuid) | `erp_property_value_set` (raw rows of the owner), then facet values of the product | #451. Own inbox lane `erp-integration-inbox-properties`. The set (catalog rows only) is stored and resolved against the catalogs below by `PropertyFacetLinkService.relinkOwner` on a new set and on every product event (a product without a stored set has its characteristic links cleared), so a set may arrive before its definitions. Facet `characteristic:<property name>`, facet value code = value name, linked on the Vendure product join table (variants are not linked). Only catalog values are facetable (a multiple value gives one facet value per member); number, string and boolean rows never become facet values (distinct per product, they would grow the facet values without bound) and are kept in `erp_property_typed_value` (#453: ownerId, propertyId, kind text|number|boolean, valueKey, textValue/numberValue/boolValue; several values per property; replaced per owner under the `product-properties:<owner>` lock in the handler's transaction, removed by a tombstone, an empty set or a non-product owner; the property name is read by joining `erp_property`, inactive properties are not exposed; admin query `characteristicFilterKeys` reads it (a scan of the typed table: editor-time, not for a hot path); the patrol does not check this table). After the #453 deploy the property streams must be reseeded via `/api/reseed/v1` to fill it (owner allowed); names over 255 characters, manufacturer references and inactive properties or values are not linked. Only product owners and only catalog rows are stored (other owner types are dropped at intake, typed rows go to the typed table; an empty set deletes the row). Not reconciled upstream (no summary); the scheduled task `erp-integration-property-link-patrol` re-checks 300 stored sets a minute against their links (a full cycle of about 87k owners takes roughly five hours, the cursor is in memory so a restart starts a new cycle), repairs differences, and once per cycle removes characteristic links of products without a set (corrections are logged as a warning). Not replayable by aggregate type: a reseed is a republish of the compacted topic requested from Integration Service (dry run first). Staleness shows in the stream health table (lag, pending, failed per stream). |
| `object-property`, `object-property-value`, `multiple-property-value` | `erp.object-property.events.v1`, `erp.object-property-value.events.v1`, `erp.multiple-property-value.events.v1` | `erp_property`, `erp_property_value`, queue `erp_property_relink_queue` | #451. Property name = `description`; a value's property = `ownerId`; a multiple value keeps `propertyValues` as `memberIds`. Entities are keyed by uuid, the latest version wins; an unchanged redelivery is a no-op. A change only queues the owners whose stored set mentions it (one set-based insert, jsonb containment with a GIN index that exists in the migration only); the scheduled task `erp-integration-property-relink` recomputes 200 owners per batch, oldest first, so an owner queued many times is relinked once and a failed one stays queued. Not reconciled. |
| `staff-record` | not subscribed | none | Deferred, see the map file. |

Moved off the owner events: counterparty and organization address, phone, e-mail; trading point address and phone; organization bank requisites (derived from `mainBankAccountId` through `bank-account` and `bank`); user e-mail, department, position (department and position have no source now).
