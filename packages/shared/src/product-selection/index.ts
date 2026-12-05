// The product selection rule model shared by its owners (docs/product-selection.md). Backend-only.
export type {
    ProductRuleFilter,
    ProductRuleInput,
    ProductRuleRow,
    TypedCharacteristic,
    TypedCharacteristicKind,
} from './types';
export {
    MAX_CHARACTERISTIC_KEY_LENGTH,
    MAX_CONTAINS_LENGTH,
    MAX_EXPLICIT_PRODUCTS_PER_RULE,
    MAX_RULES_PER_TERRITORY,
    MAX_TYPED_CONDITIONS_PER_RULE,
    MIN_NAME_PART_LENGTH,
    PRODUCT_PREVIEW_CAP,
} from './limits';
export { normalizeFilter, normalizeRules } from './validation';
export { normalizeTyped, typedConditionsSql, TYPED_VALUE_TABLE } from './typed-characteristics';
export {
    activeRules,
    effectiveRangeCte,
    filterConditionSql,
    PRODUCT_MANUFACTURER_COLUMN,
    SqlParams,
} from './sql';
export { planRuleChange } from './versioning';
export type { RuleChange, StoredRule } from './versioning';
export { toRuleInputs } from './args';
export type { RuleInputArgs } from './args';
export {
    MAX_PRODUCT_LIST_TAKE,
    MIN_PRODUCT_LIST_SEARCH,
    NAME_SQL,
    normalizePaging,
    productListSql,
    readProductList,
} from './list';
export type { ProductListItemDto, ProductListPaging } from './list';
export { everApplied, RULE_HISTORY_CEILING, ruleHistory, rulesFrom } from './stored';
export { compileSelection } from './analytics-compile';
export { MAX_CONDITIONS_PER_LIST } from './analytics-conditions';
export type {
    CompiledSelection,
    SelectionCondition,
    SelectionPeriod,
    SelectionPropertyFilter,
} from './analytics-conditions';
