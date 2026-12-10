import { describe, expect, it } from 'vitest';
import enCustomers from '../../i18n/en/customers';
import enPortalUsers from '../../i18n/en/partnerPortalUsers';
import ruPortalUsers from '../../i18n/ru/partnerPortalUsers';
import { portalRoleKey, portalUserName, unlistedUserCount } from '../../api/partnerPortalUsers';

describe('partner portal users helpers', () => {
    it('maps a known role to its translation key and leaves an unknown one unmapped', () => {
        expect(portalRoleKey('buyer')).toBe('customers.portalUsers.roles.buyer');
        expect(portalRoleKey('mystery')).toBeNull();
        expect(portalRoleKey(null)).toBeNull();
        expect(Object.keys(enCustomers.portalUsers.roles)).toContain('buyer');
    });

    it('builds the display name from the parts that exist', () => {
        expect(portalUserName({ firstName: 'Ann', lastName: 'Lee' })).toBe('Ann Lee');
        expect(portalUserName({ firstName: '', lastName: 'Lee' })).toBe('Lee');
        expect(portalUserName({ firstName: '', lastName: '' })).toBe('');
    });

    it('counts the logins the server did not return', () => {
        expect(unlistedUserCount({ userCount: 25, users: new Array(20).fill(null) })).toBe(5);
        expect(unlistedUserCount({ userCount: 0, users: [] })).toBe(0);
    });

    it('has the same message keys in both languages', () => {
        expect(Object.keys(ruPortalUsers).sort()).toEqual(Object.keys(enPortalUsers).sort());
    });
});
