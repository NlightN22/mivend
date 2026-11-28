import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { ChangeJournalFilter } from '../api/changeJournal';
import { dateConditionRange, listConditionValues } from './dateConditionRange';

// Pickers on the page: condition key, then the server list pair it fills.
const LIST_ARGS = {
    entityType: ['entityTypes', 'excludeEntityTypes'],
    actorType: ['actorTypes', 'excludeActorTypes'],
    userId: ['userIds', 'excludeUserIds'],
    administrator: ['administratorIds', 'excludeAdministratorIds'],
} as const;

export function toChangeJournalFilter(conditions: FilterCondition[]): ChangeJournalFilter {
    const filter: Record<string, unknown> = {};
    for (const [key, [include, exclude]] of Object.entries(LIST_ARGS)) {
        const picked = listConditionValues(conditions, key);
        if (picked.in) filter[include] = picked.in;
        if (picked.notIn) filter[exclude] = picked.notIn;
    }
    const range = dateConditionRange(conditions, 'occurredAt');
    if (range.from) filter.occurredAfter = range.from;
    if (range.to) filter.occurredBefore = range.to;
    return filter as ChangeJournalFilter;
}

// Old links carried `?entityType=Name`; they open as an "is one of" condition on the object type.
export function legacyEntityTypeCondition(value: unknown): FilterCondition[] {
    return typeof value === 'string' && value.trim()
        ? [{ columnKey: 'entityType', operator: 'in', value: [value.trim()] }]
        : [];
}
