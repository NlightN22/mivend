import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { EntityVersionListOptions } from '../../api/history';
import { dateConditionRange, listConditionValues } from '../../utils/dateConditionRange';

export function toHistoryOptions(
    search: string,
    conditions: FilterCondition[],
): EntityVersionListOptions {
    const action = listConditionValues(conditions, 'action');
    const entityName = listConditionValues(conditions, 'entityName');
    const changedBy = listConditionValues(conditions, 'changedBy');
    const range = dateConditionRange(conditions, 'createdAt');
    return {
        search: search.trim() || undefined,
        actions: action.in,
        excludeActions: action.notIn,
        entityNames: entityName.in,
        excludeEntityNames: entityName.notIn,
        administratorIds: changedBy.in,
        excludeAdministratorIds: changedBy.notIn,
        createdAfter: range.from,
        createdBefore: range.to,
    };
}
