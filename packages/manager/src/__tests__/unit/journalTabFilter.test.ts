import { describe, expect, it } from 'vitest';
import { toJournalFilter } from '../../components/change-journal/journalTabFilter';

describe('toJournalFilter', () => {
    it('maps a blank state to an empty filter', () => {
        expect(toJournalFilter(' ', [])).toEqual({
            search: undefined,
            actions: undefined,
            excludeActions: undefined,
            actorTypes: undefined,
            excludeActorTypes: undefined,
            administratorIds: undefined,
            excludeAdministratorIds: undefined,
            occurredAfter: undefined,
            occurredBefore: undefined,
        });
    });

    it('maps search, select conditions and the date range, never an entity type', () => {
        const filter = toJournalFilter(' phone ', [
            { columnKey: 'action', operator: 'in', value: ['update'] },
            { columnKey: 'actor', operator: 'notIn', value: ['acting'] },
            { columnKey: 'administrator', operator: 'in', value: ['4', '<not-specified>'] },
            { columnKey: 'occurredAt', operator: 'before', value: '2026-03-10' },
            { columnKey: 'entityType', operator: 'eq', value: 'Order' },
        ]);
        expect(filter).toMatchObject({
            search: 'phone',
            actions: ['update'],
            excludeActorTypes: ['acting'],
            administratorIds: ['4', ''],
            occurredBefore: new Date('2026-03-10T00:00:00').toISOString(),
        });
        expect(filter).not.toHaveProperty('entityType');
    });
});
