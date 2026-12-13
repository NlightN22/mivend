import { describe, expect, it } from 'vitest';

import { allApproved } from '../../discount-grant-apply.service';

const row = (floorRequired: number) => ({ floorRequired, floorApproved: 0, grantApproved: false });

describe('a grant below the floor needs every approval', () => {
    it('a plain grant is approved by its own approval alone', () => {
        expect(allApproved(row(0), 'grant')).toBe(true);
    });

    it('waits for the grant approval and every floor approval, in any order', () => {
        const a = row(2);
        expect([allApproved(a, 'floor'), allApproved(a, 'grant'), allApproved(a, 'floor')]).toEqual(
            [false, false, true],
        );
        const b = row(2);
        expect([allApproved(b, 'grant'), allApproved(b, 'floor'), allApproved(b, 'floor')]).toEqual(
            [false, false, true],
        );
    });

    it('does not count the same side twice for the grant approval', () => {
        const r = row(1);
        expect(allApproved(r, 'grant')).toBe(false);
        expect(allApproved(r, 'grant')).toBe(false);
        expect(allApproved(r, 'floor')).toBe(true);
    });
});
