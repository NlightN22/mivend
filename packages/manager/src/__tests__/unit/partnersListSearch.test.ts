import { describe, expect, it } from 'vitest';
import { BLANK_PARTNERS_FILTERS, toPartnerOptions } from '../../api/partnersList';

describe('partners list search box', () => {
    it('matches the partner name or number', () => {
        const { filter } = toPartnerOptions(
            { ...BLANK_PARTNERS_FILTERS, search: ' 0010002407 ' },
            [],
        );
        expect(filter?._and).toEqual([
            { _or: [{ name: { contains: '0010002407' } }, { number: { contains: '0010002407' } }] },
        ]);
    });

    it('adds no condition for a blank search', () => {
        expect(
            toPartnerOptions({ ...BLANK_PARTNERS_FILTERS, search: '  ' }, []).filter?._and,
        ).toBeUndefined();
    });
});
