export * from './upload-limits';
export * from './sync';
export * from './testing/postgres-test-schema';
export * from './testing/transactional-test-connection';
export * from './testing/query-counting-logger';
export * from './testing/row-budget';
export * from './testing/search-key-triggers';
export * from './testing/partner-member-mirror';
export * from './testing/partner-owner-tables';
// vendure-events.ts is backend-only (imports @vendure/core) — same "never touched by Vite"
// carve-out as sync.ts above, see that comment.
export * from './vendure-events';
export * from './list-filter-engine';
export * from './member-filter';
export { groupSubtreeSql } from './group-subtree-sql';
export * from './list-suggest';
export { SearchKeyColumn } from './search-key-column';
export {
    MAX_SEARCH_INPUT,
    MatchRank,
    foldKey,
    rankMatch,
    searchVariants,
    swapLayout,
    type MatchRankValue,
} from './lang-search';
export { langSearchSql, type LangSearchSql } from './lang-search-query';
export {
    FOLD_KEY_FUNCTION,
    FOLD_KEY_FUNCTION_SQL,
    SEARCH_KEYED_TABLES,
    SEARCH_KEY_INDEX_NAMES,
    searchKeyBackfillBatchSql,
    searchKeyColumnSql,
    searchKeyIndexes,
    searchKeyTriggerSql,
    type SearchKeyedTable,
} from './lang-search-sql';
export * from './paginate-query';
export * from './inbound-error-provider';
export {
    FREIGHT_SHIPPING_METHOD_CODE,
    PICKUP_SHIPPING_METHOD_CODE,
    hasFreightShippingLine,
} from './deliveryMethods';
export {
    lockAggregates,
    tryLockAggregate,
    withAggregateLock,
    withClientAggregateLock,
} from './aggregate-lock';
export { withOrderCancelLocks } from './order-cancel-locks';
export { withSavepoint } from './savepoint';
export { ctxQuery } from './ctx-query';
export * from './bounded-read';
export * from './bounded-read-warn';
export { CtxLoader } from './ctx-loader';
export { contentHash } from './content-hash';
export { replaceMembership } from './replace-membership';
export type { MembershipTable } from './replace-membership';

// Named re-exports, not `export *`: Vite/Rollup CJS interop can't detect the __exportStar loop
// tsc must emit static `exports.foo = ...` assignments for browser-bundled consumers.
export { CREDIT_LIMIT_EXCEEDED_KEY, CREDIT_OVERDUE_KEY } from './creditLimit';
export {
    AWAITING_MANAGER_KEY,
    CARD_AMOUNT_CHANGED_CODE,
    APPROVAL_REASON_CODES,
    CREDIT_ACKNOWLEDGED_KEY,
    EXPECTED_AMOUNT_KEY,
    DEFAULT_DEFERRED_MAX_RESERVATION_DAYS,
    DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS,
    DEFAULT_PREPAYMENT_RESERVE_DAYS,
    isLimitControlled,
    DEFAULT_PROFORMA_PAYMENT_TERM_DAYS,
    PAYMENT_FORMS,
    PAYMENT_FORM_BY_METHOD_CODE,
    PLACEMENT_KEY,
    type PaymentForm,
    type PlacementMetadata,
    type PlacementRoute,
} from './paymentPolicy';
export type { ApprovalReasonCode } from './paymentPolicy';

export {
    buildFacetValueFilters,
    buildFacetGroups,
    type FacetGroup,
    type FacetValue,
    type EsFacetValueResult,
} from './catalogFacets';

export {
    buildCategoryTree,
    buildCategoryPanel,
    applyCategoryCounts,
    findCategoryPath,
    filterVisibleCrumbs,
    fetchAllCollections,
    COLLECTIONS_PAGE_SIZE,
    type CategoryCrumb,
    type CategoryPanelData,
    resolveCategoryFacetValueId,
    type CollectionNode,
    type RawCollection,
} from './collectionTree';

// Backend-only (imports Node's `crypto`) — same "never touched by Vite" carve-out as
// vendure-events.ts above.

export { isUnconfirmedTaxRateName, unconfirmedTaxRateName } from './vatRate';
export { cronEveryMs } from './scheduled-task-cron';
export { lastDailyInstant } from './daily-instant';
export {
    CATEGORY_FACET_CODE,
    CATEGORY_SLUG_PREFIX,
    buildCategoryFacetFilter,
    categorySlug,
    categoryErpIdFromSlug,
    collectFacetValueIds,
    planCategoryVisibilityUpdates,
    resolveCategoryIsPrivate,
    type CategoryVisibilityNode,
} from './categoryCollectionFilter';
export {
    CATEGORY_TREE_LOCK,
    CATEGORY_TREE_LOCK_IDLE_MS,
    CATEGORY_TREE_LOCK_OPTIONS,
    CATEGORY_TREE_LOCK_SLOW_HOLD_MS,
    CATEGORY_TREE_LOCK_WAIT_MS,
    recomputeCategoryTree,
} from './recomputeCategoryTree';
export {
    HIDDEN_CATEGORY_FACET_VALUE_IDS_SQL,
    MAX_EXCLUDE_CATEGORY_IDS,
    excludeCategoryIdsFor,
    productInHiddenCategorySql,
    productNotInHiddenCategorySql,
    type HiddenCategoryRow,
} from './hiddenCategoryProducts';
export {
    ensureParentCategoryCollection,
    moveCategoryIfParentChanged,
} from './categoryParentCollection';
export {
    CHARACTERISTIC_FACET_PREFIX,
    characteristicFacetCode,
    characteristicKeyFromFacetCode,
} from './characteristicFacet';
export { UuidEntity } from './uuid-entity';
export { documentNumberSearchTerm, normalizeDocumentNumber } from './documentNumberSearch';
export {
    API_KEY_MIN_LENGTH,
    extractApiKey,
    isApiKeyUsable,
    ERP_CALLBACK_DEV_PLACEHOLDER_KEY,
    isRestSurfaceEnabled,
    productionRejectValues,
    verifyApiKey,
    type ApiKeyHeaders,
    type ApiKeyOptions,
} from './api-key';
export { isNewerVersion, shouldApplyDocument } from './ordering-version';
export { bigintNumber, toMinorUnits } from './money';

export { classifySelectionFilter } from './selection-filter';
export type { FilterClassification, FilterField, FilterSide, FilterTerm } from './selection-filter';
export { evaluateCounterpartyTerms, evaluateProductTerms } from './selection-filter-eval';
export type { ProductAttributes, RefResolution } from './selection-filter-eval';
export { loadFilterTerms, replaceFilterTerms } from './filter-terms';
export type { FilterTermTable } from './filter-terms';
export * from './contactValidation';
export * from './field-validation';
export { ErpMirrorEntity } from './erp-mirror-entity';
export { currencyCodesOf, toAlphaCurrency } from './currency-code';
export * from './object-store';
export * from './testing/memory-object-store';
export * from './testing/test-object-bucket';
export {
    MAX_CHARACTERISTIC_KEY_LENGTH,
    MAX_CONTAINS_LENGTH,
    MAX_EXPLICIT_PRODUCTS_PER_RULE,
    MAX_RULES_PER_TERRITORY,
    MAX_TYPED_CONDITIONS_PER_RULE,
    MIN_NAME_PART_LENGTH,
    normalizeFilter,
    normalizeRules,
    normalizeTyped,
    typedConditionsSql,
    TYPED_VALUE_TABLE,
    activeRules,
    effectiveRangeCte,
    filterConditionSql,
    PRODUCT_MANUFACTURER_COLUMN,
    SqlParams,
    planRuleChange,
    everApplied,
    RULE_HISTORY_CEILING,
    ruleHistory,
    rulesFrom,
    toRuleInputs,
    PRODUCT_PREVIEW_CAP,
    MAX_PRODUCT_LIST_TAKE,
    MIN_PRODUCT_LIST_SEARCH,
    NAME_SQL,
    normalizePaging,
    productListSql,
    readProductList,
    compileSelection,
    MAX_CONDITIONS_PER_LIST,
} from './product-selection';
export type {
    ProductRuleFilter,
    ProductRuleInput,
    ProductRuleRow,
    TypedCharacteristic,
    TypedCharacteristicKind,
    RuleChange,
    StoredRule,
    RuleInputArgs,
    ProductListItemDto,
    ProductListPaging,
    CompiledSelection,
    SelectionCondition,
    SelectionPeriod,
    SelectionPropertyFilter,
} from './product-selection';
export { assertIsoDay, localIsoDay } from './iso-day';
export * from './contract-renewal-refusals';
export * from './derived-territory-membership-sql';
export * from './ownership-filter';
export * from './partner-owner-sql';
export * from './partner-primary-territory-sql';
export * from './administrator-name';
export * from './special-terms-caps';
