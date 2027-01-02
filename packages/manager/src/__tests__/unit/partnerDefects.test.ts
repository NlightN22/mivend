import { describe, expect, it } from 'vitest';
import { portalRoleKey, tabFromQuery, visibleDefectTabs } from '../../api/partnerDefects';

describe('visibleDefectTabs', () => {
    it('shows only the tabs whose query the caller may run', () => {
        expect(visibleDefectTabs(() => false)).toEqual(['unmanaged', 'sites', 'similar']);
        expect(visibleDefectTabs(p => p === 'ManageCounterpartyPortalAccess')).toEqual([
            'unmanaged',
            'portal-users',
            'sites',
            'similar',
        ]);
        expect(visibleDefectTabs(() => true)).toEqual([
            'unmanaged',
            'portal-users',
            'tax-id',
            'not-ready',
            'sites',
            'similar',
            'hierarchy',
            'credit-terms',
            'contracts',
            'branchless',
        ]);
    });

    it('offers the counterparties without a branch with the counterparty right', () => {
        expect(visibleDefectTabs(p => p === 'ReadCounterparty')).toContain('branchless');
        expect(visibleDefectTabs(p => p !== 'ReadCounterparty')).not.toContain('branchless');
    });

    it('offers the payment term gaps only with the credit right', () => {
        expect(visibleDefectTabs(p => p === 'ReadCounterpartyCredit')).toContain('credit-terms');
        expect(visibleDefectTabs(p => p !== 'ReadCounterpartyCredit')).not.toContain(
            'credit-terms',
        );
    });

    it('offers the reporting gaps only with the access-control right', () => {
        expect(visibleDefectTabs(p => p === 'ManageAccessControl')).toContain('hierarchy');
        expect(visibleDefectTabs(p => p !== 'ManageAccessControl')).not.toContain('hierarchy');
    });
});

describe('tabFromQuery', () => {
    const allowed = ['unmanaged', 'tax-id'] as const;

    it('takes a known tab and falls back to the first allowed one', () => {
        expect(tabFromQuery('tax-id', allowed)).toBe('tax-id');
        expect(tabFromQuery(['tax-id'], allowed)).toBe('tax-id');
        expect(tabFromQuery('portal-users', allowed)).toBe('unmanaged');
        expect(tabFromQuery(undefined, allowed)).toBe('unmanaged');
    });
});

describe('portalRoleKey', () => {
    it('maps known roles and leaves unknown ones to the raw fallback', () => {
        expect(portalRoleKey('buyer')).toBe('customers.portalUsers.roles.buyer');
        expect(portalRoleKey('new_role')).toBeNull();
        expect(portalRoleKey(null)).toBeNull();
    });
});
