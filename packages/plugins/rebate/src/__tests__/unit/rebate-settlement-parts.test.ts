import { describe, expect, it } from 'vitest';

import {
    partNumber,
    partUuid,
    rollUpStatus,
    splitByOrganization,
} from '../../rebate-settlement-parts';

const S = '37cbe196-2831-4f93-a719-5ae725aa006b';

describe('settlement parts', () => {
    it('keeps the uuid of a part stable and distinct per organization', () => {
        expect(partUuid(S, 'org-a')).toBe(partUuid(S, 'org-a'));
        expect(partUuid(S, 'org-a')).not.toBe(partUuid(S, 'org-b'));
        expect(partUuid(S, 'org-a')).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        );
    });

    it('numbers the parts after the settlement', () => {
        expect(partNumber('1000000002', 0)).toBe('1000000002-01');
        expect(partNumber('1000000002', 11)).toBe('1000000002-12');
    });

    it('splits one organization into one part with the whole amount', () => {
        expect(splitByOrganization([{ organizationId: 'a', rebateAmount: 7 }], ['a'])).toEqual([
            { organizationId: 'a', amount: 7 },
        ]);
    });

    it('splits three organizations so the parts add up to the settlement', () => {
        const lines = [
            { organizationId: 'c', rebateAmount: 3 },
            { organizationId: 'a', rebateAmount: 5 },
            { organizationId: 'b', rebateAmount: 1 },
            { organizationId: 'a', rebateAmount: 2 },
        ];
        const parts = splitByOrganization(lines, ['a', 'b', 'c'])!;
        expect(parts.map(p => p.organizationId)).toEqual(['a', 'b', 'c']);
        expect(parts.reduce((t, p) => t + p.amount, 0)).toBe(11);
        expect(parts.map(p => p.amount)).toEqual([7, 1, 3]);
    });

    it('refuses a line without an organization or of an unknown one', () => {
        expect(splitByOrganization([{ organizationId: null, rebateAmount: 1 }], ['a'])).toBeNull();
        expect(splitByOrganization([{ organizationId: 'z', rebateAmount: 1 }], ['a'])).toBeNull();
    });

    it('rolls the statuses of the parts up to the settlement', () => {
        expect(rollUpStatus(['posted', 'posted'])).toBe('posted');
        expect(rollUpStatus(['posted', 'rejected'])).toBe('rejected');
        expect(rollUpStatus(['accepted', 'posted'])).toBe('accepted');
        expect(rollUpStatus(['accepted', 'not_sent'])).toBe('not_sent');
        expect(rollUpStatus([])).toBe('not_sent');
    });
});
