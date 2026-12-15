import { describe, expect, it } from 'vitest';

import { decideAction, eligibility, responsibleInScope } from '../../sync/partner-sync-rules';

const ok = {
    exists: true,
    groupConfigured: true,
    inGroup: true,
    isActive: true,
    taxId: '7700001111',
};

describe('eligibility', () => {
    it('accepts a group member with a valid tax id', () => {
        expect(eligibility(ok)).toBeNull();
        expect(eligibility({ ...ok, taxId: '770000111122' })).toBeNull();
    });

    it.each([
        [{ exists: false }, 'not-found'],
        [{ groupConfigured: false }, 'sync-not-configured'],
        [{ inGroup: false }, 'outside-group'],
        [{ isActive: false }, 'inactive'],
        [{ taxId: null }, 'no-valid-tax-id'],
        [{ taxId: '12345' }, 'no-valid-tax-id'],
        [{ taxId: '1111111111' }, 'no-valid-tax-id'],
    ])('refuses %j as %s', (over, reason) => {
        expect(eligibility({ ...ok, ...over })).toBe(reason);
    });
});

describe('decideAction', () => {
    it('creates with no partner, joins with one, asks staff with two', () => {
        expect(decideAction([])).toBe('create');
        expect(decideAction([4, 4, 4])).toBe('join');
        expect(decideAction([4, 9])).toBe('review');
    });
});

describe('responsibleInScope', () => {
    it('keeps the manager only inside the scope', () => {
        expect(responsibleInScope('5', { all: true, administratorIds: [] })).toBe('5');
        expect(responsibleInScope('5', { all: false, administratorIds: ['5', '6'] })).toBe('5');
        expect(responsibleInScope('9', { all: false, administratorIds: ['5'] })).toBeNull();
        expect(responsibleInScope(null, { all: true, administratorIds: [] })).toBeNull();
    });
});

describe('creation needs a manager', () => {
    const all = { all: true, administratorIds: [] };

    it('a component with a manager in scope creates, without or outside the scope it does not', () => {
        expect(responsibleInScope('5', all)).not.toBeNull();
        expect(responsibleInScope(null, all)).toBeNull();
        expect(responsibleInScope('9', { all: false, administratorIds: ['5'] })).toBeNull();
    });

    it('joining an existing partner is decided without a manager', () => {
        expect(decideAction([4])).toBe('join');
    });

    it('two partners still go to review', () => {
        expect(decideAction([4, 9])).toBe('review');
    });
});
