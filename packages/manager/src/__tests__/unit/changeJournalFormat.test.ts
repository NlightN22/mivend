import { describe, expect, it } from 'vitest';
import type { ChangeJournalEntry } from '../../api/changeJournal';
import {
    changeLines,
    formatAction,
    formatActor,
    formatSource,
    formatValue,
} from '../../utils/changeJournalFormat';
import { toChangeJournalFilter, legacyEntityTypeCondition } from '../../utils/changeJournalFilter';

function entry(patch: Partial<ChangeJournalEntry>): ChangeJournalEntry {
    return {
        id: '1',
        occurredAt: '2026-11-10T10:00:00.000Z',
        actorType: 'system',
        userId: null,
        administratorId: null,
        source: 'background',
        entityType: 'TradingPoint',
        entityId: '7',
        action: 'update',
        changes: {},
        ...patch,
    };
}

const names = (id: string): string | null => (id === '5' ? 'Anna Admin' : null);

describe('formatActor', () => {
    it('names a known administrator and falls back to the id for an unknown one', () => {
        expect(
            formatActor(entry({ actorType: 'administrator', administratorId: '5' }), names),
        ).toBe('Administrator: Anna Admin');
        expect(
            formatActor(entry({ actorType: 'administrator', administratorId: '9' }), names),
        ).toBe('Administrator: #9');
    });

    it('shows the acting manager and the customer user it acted for', () => {
        const acting = entry({ actorType: 'acting', administratorId: '5', userId: '42' });
        expect(formatActor(acting, names)).toBe(
            'Anna Admin on behalf of the portal user (user #42)',
        );
    });

    it('shows a customer by user id and the system without ids', () => {
        expect(formatActor(entry({ actorType: 'customer', userId: '42' }), names)).toBe(
            'Portal user: user #42',
        );
        expect(formatActor(entry({ actorType: 'system' }), names)).toBe('System');
    });
});

describe('formatSource', () => {
    it.each([
        ['admin-api:updateTradingPointDetails', 'Admin API: updateTradingPointDetails'],
        ['shop-api:addItemToOrder', 'Storefront: addItemToOrder'],
        ['shop-api:rest:POST /payments/callback', 'REST: POST /payments/callback'],
        [
            'scheduled-task:settlement-reconcile-pending',
            'Scheduled task: settlement-reconcile-pending',
        ],
        ['background', 'Background processing'],
        ['something-new', 'something-new'],
    ])('%s', (source, expected) => {
        expect(formatSource(source)).toBe(expected);
    });
});

describe('changeLines', () => {
    it('renders before/after, empty values and a redacted field without its value', () => {
        const lines = changeLines({
            name: { before: 'Old', after: 'New' },
            phone: { after: '' },
            passwordHash: { redacted: true },
            contacts: { before: null, after: [{ name: 'A' }] },
        });
        expect(lines).toEqual([
            { field: 'name', before: 'Old', after: 'New', redacted: false },
            { field: 'phone', before: '—', after: '—', redacted: false },
            {
                field: 'passwordHash',
                before: 'changed, value hidden',
                after: 'changed, value hidden',
                redacted: true,
            },
            { field: 'contacts', before: '—', after: '[{"name":"A"}]', redacted: false },
        ]);
    });

    it('returns nothing for a non-object payload', () => {
        expect(changeLines(null)).toEqual([]);
        expect(changeLines('x')).toEqual([]);
    });

    it('formats scalars and keeps unknown actions as they are', () => {
        expect(formatValue(false)).toBe('false');
        expect(formatValue(0)).toBe('0');
        expect(formatAction('soft-remove')).toBe('Archived');
        expect(formatAction('merge')).toBe('merge');
    });
});

describe('toChangeJournalFilter', () => {
    it('omits blank conditions', () => {
        expect(toChangeJournalFilter([])).toEqual({});
    });

    it('maps pickers to server lists, Not specified to the empty member, and dates to a day range', () => {
        const filter = toChangeJournalFilter([
            { columnKey: 'entityType', operator: 'in', value: ['TradingPoint', 'Order'] },
            { columnKey: 'actorType', operator: 'notIn', value: ['system'] },
            { columnKey: 'userId', operator: 'in', value: ['42', '<not-specified>'] },
            { columnKey: 'administrator', operator: 'notIn', value: ['5'] },
            { columnKey: 'occurredAt', operator: 'between', value: ['2026-11-01', '2026-11-10'] },
        ]);
        expect(filter).toEqual({
            entityTypes: ['TradingPoint', 'Order'],
            excludeActorTypes: ['system'],
            userIds: ['42', ''],
            excludeAdministratorIds: ['5'],
            occurredAfter: new Date(2026, 10, 1).toISOString(),
            occurredBefore: new Date(2026, 10, 11).toISOString(),
        });
    });

    it('turns an old entityType link into an is-one-of condition', () => {
        expect(legacyEntityTypeCondition(' TradingPoint ')).toEqual([
            { columnKey: 'entityType', operator: 'in', value: ['TradingPoint'] },
        ]);
        expect(legacyEntityTypeCondition('')).toEqual([]);
        expect(legacyEntityTypeCondition(undefined)).toEqual([]);
    });
});
