import { describe, expect, it } from 'vitest';
import { isMissingPermission } from '../../router/permissions';

const holder = (...names: string[]): { hasPermission: (n: string) => boolean } => ({
    hasPermission: n => names.includes(n),
});
const both = { requiresAllPermissions: ['ReadAnalytics', 'ReadTerritories'] };

describe('isMissingPermission', () => {
    it('needs every right of an all-list', () => {
        expect(isMissingPermission(both, holder('ReadAnalytics'))).toBe(true);
        expect(isMissingPermission(both, holder('ReadTerritories'))).toBe(true);
        expect(isMissingPermission(both, holder('ReadAnalytics', 'ReadTerritories'))).toBe(false);
    });

    it('needs one right of an any-list and ignores a route without lists', () => {
        const any = { requiresAnyPermission: ['A', 'B'] };
        expect(isMissingPermission(any, holder('B'))).toBe(false);
        expect(isMissingPermission(any, holder('C'))).toBe(true);
        expect(isMissingPermission({}, holder())).toBe(false);
    });
});
