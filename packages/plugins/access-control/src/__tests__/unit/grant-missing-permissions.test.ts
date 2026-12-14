import { describe, expect, it } from 'vitest';

import { DEFAULT_ROLES } from '../../default-roles';
import {
    PERMISSIONS_ADDED_BY_RELEASE,
    SCOPE_KEYS_ADDED_BY_RELEASE,
} from '../../default-role-release-grants';
import { planRoleGrants } from '../../grant-missing-permissions';
import { DEFAULT_ROLE_PERMISSIONS_AT_1_1_18 } from './default-role-permissions-baseline';

// Roles that first shipped after the baseline are created whole by bootstrap; only rights added later need an entry.
const INITIAL_RIGHTS_OF_LATER_ROLES: Record<string, string[]> = {
    marketer: [
        'ReadCatalog',
        'ReadCounterparty',
        'ReadCounterpartyCredit',
        'ReadPartners',
        'ReadRebate',
        'ManageRebateProgram',
        'ManageMarketingActivity',
        'RequestDiscountGrantApproval',
        'ManageCommercialScope',
    ],
    'commercial-settings-admin': [
        'ReadCatalog',
        'ManageCommercialSettings',
        'ManageCommercialScope',
    ],
};

const perm = [{ release: 'r1', roleCode: 'manager', permission: 'NewRight' }];

describe('release grant entries', () => {
    it('name existing default roles and rights the code lists for that role', () => {
        for (const grant of PERMISSIONS_ADDED_BY_RELEASE) {
            const role = DEFAULT_ROLES.find(d => d.code === grant.roleCode);
            expect(role?.permissions).toContain(grant.permission);
        }
        for (const grant of SCOPE_KEYS_ADDED_BY_RELEASE) {
            const role = DEFAULT_ROLES.find(d => d.code === grant.roleCode);
            expect(role?.accessScopeConfig).toHaveProperty(grant.resource);
        }
    });

    it('deliver the 1.1.8 power-of-attorney right to its three roles', () => {
        const grants = PERMISSIONS_ADDED_BY_RELEASE.filter(g => g.release === '1.1.8');
        expect(grants.map(g => g.roleCode).sort()).toEqual([
            'department-head',
            'general-director',
            'security-officer',
        ]);
    });

    it('list every right a default role gained after the baseline, so existing roles receive it', () => {
        const listed = new Set(
            PERMISSIONS_ADDED_BY_RELEASE.map(g => `${g.roleCode}:${g.permission}`),
        );
        const missing = DEFAULT_ROLES.flatMap(role =>
            role.permissions
                .filter(p => !DEFAULT_ROLE_PERMISSIONS_AT_1_1_18[role.code]?.includes(p))
                .filter(p => !INITIAL_RIGHTS_OF_LATER_ROLES[role.code]?.includes(p))
                .filter(p => !listed.has(`${role.code}:${p}`))
                .map(p => `${role.code}:${p}`),
        );
        expect(missing).toEqual([]);
    });
});

describe('manager card grant', () => {
    it('delivers ReadManagerCard to manager, department-head and general-director in 1.1.19', () => {
        const roles = PERMISSIONS_ADDED_BY_RELEASE.filter(
            g => g.permission === 'ReadManagerCard' && g.release === '1.1.19',
        );
        expect(roles.map(g => g.roleCode).sort()).toEqual([
            'department-head',
            'general-director',
            'manager',
        ]);
    });
});

describe('portal-admin is a staff-accounts role, not a sales role', () => {
    it('holds only the staff account rights and the read-only exchange health right, delivered once by the release grant', () => {
        const portalAdmin = DEFAULT_ROLES.find(r => r.code === 'portal-admin')!.permissions;
        expect([...portalAdmin].sort()).toEqual([
            'ManageAdministratorLifecycle',
            'ReadAdministrator',
            'ReadExchangeHealth',
            'ReadSettings',
        ]);
        expect(PERMISSIONS_ADDED_BY_RELEASE.filter(g => g.roleCode === 'portal-admin')).toEqual([
            { release: '1.1.52', roleCode: 'portal-admin', permission: 'ReadExchangeHealth' },
        ]);
    });
});

describe('operator price rights grant', () => {
    const rights = ['AdjustPriceWithinLimit', 'RequestPriceAdjustmentApproval'];

    it('lists both rights for the operator only, and the default role holds them', () => {
        const entries = PERMISSIONS_ADDED_BY_RELEASE.filter(g => g.release === '1.1.138');
        expect(entries.map(g => `${g.roleCode}:${g.permission}`).sort()).toEqual(
            rights.map(r => `operator:${r}`).sort(),
        );
        const operator = DEFAULT_ROLES.find(r => r.code === 'operator');
        expect(operator?.permissions).toEqual(expect.arrayContaining(rights));
    });

    it('is a no-op for an operator that already holds the rights set by hand', () => {
        const entries = PERMISSIONS_ADDED_BY_RELEASE.filter(g => g.release === '1.1.138');
        const stored = ['Authenticated', 'ReadOrder', ...rights];
        const plan = planRoleGrants('operator', stored, null, new Set(), entries, []);
        expect(plan.permissions).toEqual(stored);
        expect(plan.added).toEqual([]);
        expect(plan.record.sort()).toEqual([...rights].sort());
    });
});

describe('analytics grant', () => {
    it('delivers ReadAnalytics to manager, department-head and general-director, not the operator', () => {
        const roles = PERMISSIONS_ADDED_BY_RELEASE.filter(
            g => g.permission === 'ReadAnalytics' && g.release === '1.1.22',
        );
        expect(roles.map(g => g.roleCode).sort()).toEqual([
            'department-head',
            'general-director',
            'manager',
        ]);
    });
});

describe('planRoleGrants', () => {
    it('first run: adds an unrecorded right the role lacks, keeps hand-granted ones, records it', () => {
        const plan = planRoleGrants(
            'manager',
            ['Authenticated', 'Hand'],
            null,
            new Set(),
            perm,
            [],
        );
        expect(plan.permissions).toEqual(['Authenticated', 'Hand', 'NewRight']);
        expect(plan.record).toEqual(['NewRight']);
    });

    it('records without changing a role that already holds the right', () => {
        const plan = planRoleGrants('manager', ['NewRight'], null, new Set(), perm, []);
        expect(plan.permissions).toEqual(['NewRight']);
        expect(plan.added).toEqual([]);
        expect(plan.record).toEqual(['NewRight']);
    });

    it('does not re-add a recorded right an admin removed', () => {
        const plan = planRoleGrants(
            'manager',
            ['Authenticated'],
            null,
            new Set(['NewRight']),
            perm,
            [],
        );
        expect(plan.permissions).toEqual(['Authenticated']);
        expect(plan.record).toEqual([]);
    });

    it('ignores entries of another role', () => {
        const plan = planRoleGrants('operator', ['Authenticated'], null, new Set(), perm, []);
        expect(plan.permissions).toEqual(['Authenticated']);
    });

    it('adds a missing scope key from DEFAULT_ROLES without touching existing keys', () => {
        const withKey = [{ release: 'r2', roleCode: 'manager', resource: 'order' }];
        const plan = planRoleGrants('manager', [], { counterparty: 'all' }, new Set(), [], withKey);
        expect(plan.scope).toEqual({
            counterparty: 'all',
            order: DEFAULT_ROLES.find(d => d.code === 'manager')!.accessScopeConfig.order,
        });
        expect(plan.record).toEqual(['scope:order']);
    });

    it('never changes an existing scope key value, and skips a missing scope row', () => {
        const withKey = [{ release: 'r2', roleCode: 'manager', resource: 'order' }];
        const kept = planRoleGrants('manager', [], { order: 'all' }, new Set(), [], withKey);
        expect(kept.scope).toEqual({ order: 'all' });
        const none = planRoleGrants('manager', [], null, new Set(), [], withKey);
        expect(none.record).toEqual([]);
    });
});

describe('contract management grant', () => {
    it('delivers ManageContracts in 1.1.143 to the four sales roles and the default roles hold it', () => {
        const entries = PERMISSIONS_ADDED_BY_RELEASE.filter(
            g => g.permission === 'ManageContracts',
        );
        expect(entries.map(g => `${g.release}:${g.roleCode}`).sort()).toEqual([
            '1.1.143:department-head',
            '1.1.143:general-director',
            '1.1.143:manager',
            '1.1.143:operator',
        ]);
        for (const entry of entries) {
            const role = DEFAULT_ROLES.find(r => r.code === entry.roleCode);
            expect(role?.permissions).toContain('ManageContracts');
        }
    });
});

describe('bulk contract renewal grant', () => {
    it('delivers BulkRenewContracts in 1.1.144 to the head and the director only, and the default roles hold it', () => {
        const entries = PERMISSIONS_ADDED_BY_RELEASE.filter(
            g => g.permission === 'BulkRenewContracts',
        );
        expect(entries.map(g => `${g.release}:${g.roleCode}`).sort()).toEqual([
            '1.1.144:department-head',
            '1.1.144:general-director',
        ]);
        const holders = DEFAULT_ROLES.filter(r => r.permissions.includes('BulkRenewContracts'));
        expect(holders.map(r => r.code).sort()).toEqual(['department-head', 'general-director']);
    });
});
