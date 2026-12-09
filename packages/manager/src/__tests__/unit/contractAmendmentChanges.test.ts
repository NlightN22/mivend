// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { amendmentChanges, fieldLabel } from '../../components/contracts/amendmentChanges';

describe('amendment changes', () => {
    it('lists the keys of both sides with empty values as null', () => {
        const changes = amendmentChanges(
            { validTo: '2027-01-01', name: '' },
            { validTo: '2028-01-01' },
        );
        expect(changes.map(c => [c.before, c.after])).toEqual([
            ['2027-01-01', '2028-01-01'],
            [null, null],
        ]);
    });

    it('names a commitment field with its number', () => {
        expect(fieldLabel('commitment.0000012.target')).toContain('0000012');
    });
});
