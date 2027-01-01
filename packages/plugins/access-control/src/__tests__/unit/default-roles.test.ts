import { describe, expect, it } from 'vitest';

import { DEFAULT_ROLES } from '../../default-roles';

const byCode = (code: string): string[] =>
    DEFAULT_ROLES.find(r => r.code === code)?.permissions ?? [];

describe('default roles: finance figures', () => {
    it('every role that reads counterparties also reads their balance, turnover and credit', () => {
        const readers = DEFAULT_ROLES.filter(r => r.permissions.includes('ReadCounterparty'));
        expect(readers.length).toBeGreaterThan(0);
        for (const role of readers) {
            expect(role.permissions, role.code).toContain('ReadCounterpartyCredit');
        }
    });
});

describe('default roles: check permissions (#237)', () => {
    it('every role that reads orders can read their check results', () => {
        const readers = DEFAULT_ROLES.filter(r => r.permissions.includes('ReadOrder'));
        expect(readers.length).toBeGreaterThan(0);
        for (const role of readers) {
            expect(role.permissions, role.code).toContain('ReadCheckResults');
        }
    });

    it('only leadership manages check policies', () => {
        const managers = DEFAULT_ROLES.filter(r => r.permissions.includes('ManageCheckPolicies'));
        expect(managers.map(r => r.code).sort()).toEqual(['general-director']);
        for (const code of ['operator', 'manager', 'department-head', 'security-officer']) {
            expect(byCode(code)).not.toContain('ManageCheckPolicies');
        }
    });

    it('roles that may recompute checks keep the staff order permission', () => {
        for (const code of ['operator', 'manager', 'general-director']) {
            expect(byCode(code)).toContain('ConfirmOrder');
        }
    });
});

describe('default roles: order confirmation and correction', () => {
    it('operator, manager and director can; the department head cannot', () => {
        for (const code of ['operator', 'manager', 'general-director']) {
            expect(byCode(code)).toEqual(expect.arrayContaining(['ConfirmOrder', 'UpdateOrder']));
        }
        for (const right of ['ConfirmOrder', 'UpdateOrder', 'CreateOrder', 'CancelOrder']) {
            expect(byCode('department-head')).not.toContain(right);
        }
    });
});

describe('default roles: price type permissions (#235)', () => {
    it('ReadFloorPrice is gone and only leadership roles read confidential price types', () => {
        for (const role of DEFAULT_ROLES) expect(role.permissions).not.toContain('ReadFloorPrice');
        const readers = DEFAULT_ROLES.filter(r =>
            r.permissions.includes('ReadConfidentialPriceTypes'),
        ).map(r => r.code);
        expect(readers.sort()).toEqual(['department-head', 'general-director', 'security-officer']);
        for (const code of ['operator', 'manager']) {
            expect(byCode(code)).not.toContain('ReadConfidentialPriceTypes');
            expect(byCode(code)).not.toContain('ReadAllCustomerPriceTypes');
        }
    });
});

describe('default roles: category visibility', () => {
    it('general director holds UpdateCatalog, which the category visibility page needs', () => {
        for (const code of ['general-director']) {
            expect(byCode(code)).toContain('UpdateCatalog');
        }
    });
});

describe('default roles: shared table views', () => {
    it('only leadership and department heads manage team views', () => {
        const managers = DEFAULT_ROLES.filter(r =>
            r.permissions.includes('ManageSharedTableViews'),
        );
        expect(managers.map(r => r.code).sort()).toEqual(['department-head', 'general-director']);
    });
});

describe('default roles: deleted-contract powers of attorney (#333)', () => {
    it('roles above manager see them; operator and manager never do', () => {
        const holders = DEFAULT_ROLES.filter(r =>
            r.permissions.includes('ReadDeletedContractPowerOfAttorney'),
        );
        expect(holders.map(r => r.code).sort()).toEqual([
            'department-head',
            'general-director',
            'security-officer',
        ]);
    });
});

describe('default roles: user administration (#395)', () => {
    it('the portal admin manages staff accounts and nothing else', () => {
        const rights = byCode('portal-admin');
        expect(rights).toContain('ManageAdministratorLifecycle');
        expect(rights).toContain('ReadAdministrator');
        expect(rights).not.toContain('UpdateAdministrator');
        expect(rights).not.toContain('ManageAccessControl');
    });

    it('the portal admin reads the exchange health views but cannot change them', () => {
        const rights = byCode('portal-admin');
        expect(rights).toContain('ReadExchangeHealth');
        expect(rights).not.toContain('ManageErpIntegration');
        expect(rights).not.toContain('RecoverIntegrationEvents');
    });
});

describe('default roles: limit change request (#469)', () => {
    it('every role that manages contracts also reads the catalog for the category picker', () => {
        for (const role of DEFAULT_ROLES.filter(r => r.permissions.includes('ManageContracts')))
            expect(role.permissions, role.code).toContain('ReadCatalog');
    });
});

describe('default roles: partner structure log (#474)', () => {
    it('the role that manages the partner structure reads administrators for the actor names', () => {
        for (const role of DEFAULT_ROLES.filter(r =>
            r.permissions.includes('ManagePartnerStructure'),
        ))
            expect(role.permissions, role.code).toContain('ReadAdministrator');
    });
});

describe('default roles: the territory head right (#513)', () => {
    it('only the general director names or changes a territory head, and a release grant delivers it', async () => {
        const holders = DEFAULT_ROLES.filter(r => r.permissions.includes('AssignTerritoryHead'));
        expect(holders.map(r => r.code)).toEqual(['general-director']);
        const { PERMISSIONS_ADDED_BY_RELEASE } = await import('../../default-role-release-grants');
        expect(
            PERMISSIONS_ADDED_BY_RELEASE.filter(g => g.permission === 'AssignTerritoryHead'),
        ).toEqual([
            { release: '1.1.193', roleCode: 'general-director', permission: 'AssignTerritoryHead' },
        ]);
    });
});

describe('default roles: the rebate agreement right', () => {
    it('operator, manager, marketer and general director create it; the department head does not', async () => {
        const holders = DEFAULT_ROLES.filter(r => r.permissions.includes('ManageRebateAgreement'));
        expect(holders.map(r => r.code).sort()).toEqual([
            'general-director',
            'manager',
            'marketer',
            'operator',
        ]);
        expect(byCode('operator')).toContain('ReadRebate');
        const { PERMISSIONS_ADDED_BY_RELEASE } = await import('../../default-role-release-grants');
        const granted = PERMISSIONS_ADDED_BY_RELEASE.filter(
            g => g.permission === 'ManageRebateAgreement',
        ).map(g => g.roleCode);
        expect(granted).not.toContain('department-head');
        expect(granted).toContain('operator');
    });
});

describe('default roles: the security officer reads all partners', () => {
    it('holds the read right and the whole-company partner scope, and no partner write right', async () => {
        const role = DEFAULT_ROLES.find(r => r.code === 'security-officer');
        expect(role?.permissions).toContain('ReadPartners');
        expect(role?.permissions).toContain('ReadCounterpartyCredit');
        expect(role?.accessScopeConfig.partner).toBe('all');
        // The risk rights (#496) are the security service's own decision tool, not an edit of partner data.
        const writes = role?.permissions.filter(p => /^(Edit|Manage)Partner/.test(p));
        expect(writes).toEqual(['ManagePartnerRisk']);
        const { PERMISSIONS_ADDED_BY_RELEASE, SCOPE_KEYS_ADDED_BY_RELEASE } =
            await import('../../default-role-release-grants');
        expect(
            PERMISSIONS_ADDED_BY_RELEASE.some(
                g => g.roleCode === 'security-officer' && g.permission === 'ReadPartners',
            ),
        ).toBe(true);
        expect(
            SCOPE_KEYS_ADDED_BY_RELEASE.some(
                g => g.roleCode === 'security-officer' && g.resource === 'partner',
            ),
        ).toBe(true);
    });
});
