import { type ProductRuleFilter, type ProductRuleInput } from 'shared';

import { TerritoryRefusalError } from '../territory-errors';
import { isUuid } from './product-scope-rules';

const emptyValue = (value: unknown): boolean =>
    value == null || value === '' || (Array.isArray(value) && value.length === 0);

export const isEmptyFilter = (filter: ProductRuleFilter): boolean =>
    Object.values(filter).every(emptyValue);

export const isPinned = (rule: Pick<ProductRuleInput, 'productScopeUuid'>): boolean =>
    Boolean(rule.productScopeUuid);

// A rule is either inline or pinned: a pinned one has no own conditions, does not exclude and names a whole version.
export function assertRuleShapes(inputs: readonly ProductRuleInput[]): void {
    for (const rule of inputs) {
        if (!isPinned(rule)) {
            if (rule.scopeVersion != null)
                throw new TerritoryRefusalError('productRuleScopeConflict');
            continue;
        }
        if (!isUuid(rule.productScopeUuid as string)) {
            throw new TerritoryRefusalError('productScopeNotFound');
        }
        if (rule.exclude || !isEmptyFilter(rule.filter)) {
            throw new TerritoryRefusalError('productRuleScopeConflict');
        }
        if (!Number.isInteger(rule.scopeVersion) || (rule.scopeVersion as number) < 1) {
            throw new TerritoryRefusalError('productScopeVersionNotPublished');
        }
    }
}
