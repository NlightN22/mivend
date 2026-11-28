import { describe, expect, it } from 'vitest';
import { toHistoryOptions } from '../../components/history/historyFilter';
import { dateConditionRange } from '../../utils/dateConditionRange';

const iso = (day: string): string => new Date(`${day}T00:00:00`).toISOString();
const DAY = 24 * 60 * 60 * 1000;

describe('toHistoryOptions', () => {
    it('maps a blank state to no filters', () => {
        expect(toHistoryOptions('  ', [])).toEqual({
            search: undefined,
            actions: undefined,
            excludeActions: undefined,
            entityNames: undefined,
            excludeEntityNames: undefined,
            administratorIds: undefined,
            excludeAdministratorIds: undefined,
            createdAfter: undefined,
            createdBefore: undefined,
        });
    });

    it('maps list conditions and the search term', () => {
        const options = toHistoryOptions(' phone ', [
            { columnKey: 'action', operator: 'in', value: ['update', 'create'] },
            { columnKey: 'entityName', operator: 'notIn', value: ['TradingPoint'] },
            { columnKey: 'changedBy', operator: 'in', value: ['7'] },
        ]);
        expect(options).toMatchObject({
            search: 'phone',
            actions: ['update', 'create'],
            excludeEntityNames: ['TradingPoint'],
            administratorIds: ['7'],
        });
    });

    it('turns Not specified into the empty system member next to administrators', () => {
        const options = toHistoryOptions('', [
            { columnKey: 'changedBy', operator: 'in', value: ['7', '<not-specified>'] },
        ]);
        expect(options.administratorIds).toEqual(['7', '']);
    });

    it('ignores the single-value operators the picker no longer offers', () => {
        const options = toHistoryOptions('', [
            { columnKey: 'action', operator: 'notEq', value: 'update' },
        ]);
        expect(options.actions).toBeUndefined();
    });
});

describe('dateConditionRange', () => {
    it('covers whole local days: after starts the next day, before ends at the day start', () => {
        const after = dateConditionRange(
            [{ columnKey: 'createdAt', operator: 'after', value: '2026-03-10' }],
            'createdAt',
        );
        expect(after).toEqual({
            from: new Date(Date.parse(iso('2026-03-10')) + DAY).toISOString(),
        });
        const before = dateConditionRange(
            [{ columnKey: 'createdAt', operator: 'before', value: '2026-03-10' }],
            'createdAt',
        );
        expect(before).toEqual({ to: iso('2026-03-10') });
    });

    it('between includes both end days', () => {
        const range = dateConditionRange(
            [{ columnKey: 'createdAt', operator: 'between', value: ['2026-03-10', '2026-03-12'] }],
            'createdAt',
        );
        expect(range).toEqual({
            from: iso('2026-03-10'),
            to: new Date(Date.parse(iso('2026-03-12')) + DAY).toISOString(),
        });
    });

    it('skips other columns', () => {
        expect(
            dateConditionRange(
                [{ columnKey: 'x', operator: 'before', value: '2026-03-10' }],
                'createdAt',
            ),
        ).toEqual({});
    });
});
