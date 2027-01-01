import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.fn();
vi.mock('../../api/client', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/client')>()),
    adminApi: (...args: unknown[]) => adminApi(...args),
}));

import { AdminApiError } from '../../api/client';
import { fetchHeadCandidates } from '../../api/territories';
import { TerritoryHeadCandidatesDocument } from '../../api/generated/graphql';
import { heldTerritoryName, territoryErrorKey } from '../../composables/territoryErrors';
import en from '../../i18n/en/territories';
import ru from '../../i18n/ru/territories';

const refused = (code: string): AdminApiError => new AdminApiError('refused', { code });

describe('heldTerritoryName', () => {
    it('reads the holder of a refused second primary territory and nothing else', () => {
        const code = 'PARTNER_ALREADY_HAS_PRIMARY_TERRITORY';
        expect(heldTerritoryName(new AdminApiError('x', { code, territoryName: 'North' }))).toBe(
            'North',
        );
        expect(heldTerritoryName(new AdminApiError('x', { code }))).toBeNull();
        expect(heldTerritoryName(refused('TERRITORY_INACTIVE'))).toBeNull();
    });
});

describe('territoryErrorKey', () => {
    it.each([
        ['TERRITORY_ADMINISTRATOR_NOT_IN_TEAM', 'notInTeam'],
        ['TERRITORY_UNKNOWN_DEPARTMENT', 'unknownDepartment'],
        ['TERRITORY_CHANNEL_INACTIVE', 'channelInactive'],
        ['TERRITORY_CANNOT_BE_ASSIGNEE', 'cannotBeAssignee'],
        ['TERRITORY_INACTIVE', 'territoryInactive'],
        ['TERRITORY_FILL_NOTHING', 'fillNothing'],
        ['TERRITORY_FILL_SET_CHANGED', 'fillSetChanged'],
        ['TERRITORY_FILL_PRODUCT_REFUSED', 'fillProductRefused'],
        ['TERRITORY_HEAD_REQUIRED', 'headRequired'],
        ['TERRITORY_HEAD_NOT_ALLOWED', 'headNotAllowed'],
        ['TERRITORY_RESPONSIBLE_REQUIRED', 'responsibleRequired'],
        ['PRODUCT_SCOPE_NOT_FOUND', 'productScopeNotFound'],
        ['PRODUCT_SCOPE_RETIRED', 'productScopeRetired'],
        ['PRODUCT_SCOPE_NO_DRAFT', 'productScopeNoDraft'],
        ['PRODUCT_SCOPE_VERSION_STALE', 'productScopeVersionStale'],
        ['PRODUCT_SCOPE_RULE_INVALID', 'productScopeRuleInvalid'],
        ['PRODUCT_SCOPE_VERSION_NOT_PUBLISHED', 'productScopeVersionNotPublished'],
        ['PRODUCT_SCOPE_IN_USE', 'productScopeInUse'],
        ['PRODUCT_RULE_SCOPE_CONFLICT', 'productRuleScopeConflict'],
        ['PARTNER_ALREADY_HAS_PRIMARY_TERRITORY', 'partnerHasPrimary'],
        ['FORBIDDEN', 'forbidden'],
    ] as const)('explains %s in both languages', (code, name) => {
        expect(territoryErrorKey(refused(code), 'fallback')).toBe(`territories.errors.${name}`);
        expect(en.errors[name]).toBeTruthy();
        expect(ru.errors[name]).toBeTruthy();
    });

    it('keeps the generic text for unknown errors', () => {
        for (const error of [refused('USER_INPUT_ERROR'), refused('toString'), new Error('x')]) {
            expect(territoryErrorKey(error, 'fallback')).toBe('fallback');
        }
    });
});

describe('head options', () => {
    beforeEach(() => adminApi.mockReset());

    it('offers exactly the head candidates of the server, not the branch team', async () => {
        adminApi.mockResolvedValue({ territoryHeadCandidates: [{ id: '10', name: 'Bob Sub' }] });
        expect(await fetchHeadCandidates()).toEqual([{ value: '10', label: 'Bob Sub' }]);
        expect(adminApi).toHaveBeenCalledWith(TerritoryHeadCandidatesDocument);
    });
});
