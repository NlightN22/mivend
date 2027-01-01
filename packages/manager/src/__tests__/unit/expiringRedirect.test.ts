import { describe, expect, it } from 'vitest';
import { expiringRedirect } from '../../router/expiringRedirect';

describe('the old expiring contracts link', () => {
    it('opens the register with a term filter 30 days ahead, soonest end first', () => {
        const to = { query: {} };
        expect(expiringRedirect(to, new Date('2027-01-01T10:00:00Z'))).toEqual({
            path: '/contracts',
            query: { filters: 'validTo:before:2027-01-31', sortField: 'validTo', sortDir: 'ASC' },
        });
    });

    it('keeps the other query keys of the old link', () => {
        const to = { query: { page: '2' } };
        expect(expiringRedirect(to, new Date('2027-01-01T00:00:00Z'))).toMatchObject({
            query: { page: '2' },
        });
    });
});
