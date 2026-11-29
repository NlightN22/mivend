import type { FilterColumn } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { ManagerOption } from '../../api/orders';
import { journalUserSuggest } from '../../api/changeJournal';
import {
    ACTOR_TYPE_LABELS,
    CHANGE_JOURNAL_LABELS as L,
    ENTITY_TYPE_LABELS,
} from './changeJournalLabels';
import { JOURNALED_ENTITY_TYPES } from './journaledEntityTypes';

const PICK = ['in', 'notIn'] as const;
const toOptions = (labels: Record<string, string>): { value: string; label: string }[] =>
    Object.entries(labels).map(([value, label]) => ({ value, label }));

export function journalPageColumns(managers: ManagerOption[]): FilterColumn[] {
    return [
        { key: 'occurredAt', label: L.filterDate, type: 'date' },
        {
            key: 'entityType',
            label: L.filterEntityType,
            type: 'select',
            operators: [...PICK],
            options: JOURNALED_ENTITY_TYPES.map(value => ({
                value,
                label: ENTITY_TYPE_LABELS[value] ?? value,
            })),
        },
        {
            key: 'actorType',
            label: L.filterActorType,
            type: 'select',
            operators: [...PICK],
            options: toOptions(ACTOR_TYPE_LABELS),
        },
        {
            key: 'userId',
            label: L.filterUser,
            type: 'reference',
            operators: [...PICK],
            suggest: journalUserSuggest,
            nullable: true,
        },
        {
            key: 'administrator',
            label: L.filterAdministrator,
            type: 'select',
            operators: [...PICK],
            options: managers.map(m => ({ value: m.id, label: m.name })),
            nullable: true,
        },
    ];
}
