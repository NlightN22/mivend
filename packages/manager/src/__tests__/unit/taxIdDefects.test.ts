import { describe, expect, it } from 'vitest';
import { reasonKey, toTaxIdDefectFilter } from '../../api/taxIdDefects';
import en from '../../i18n/en/partnerTaxIdDefects';
import ru from '../../i18n/ru/partnerTaxIdDefects';

describe('tax id defects list', () => {
    it('maps every server reason to its own label and an unknown one to the neutral label', () => {
        expect(reasonKey('EMPTY')).toBe('partners.taxIdDefects.reason.EMPTY');
        expect(reasonKey('REPEATED_DIGIT')).toBe('partners.taxIdDefects.reason.REPEATED_DIGIT');
        expect(reasonKey('SOMETHING_NEW')).toBe('partners.taxIdDefects.reason.unknown');
    });

    it('adds the search box as a name condition next to the builder ones', () => {
        expect(toTaxIdDefectFilter({ search: ' Alpha ', conditions: [] }, [])).toEqual({
            _and: [{ shortName: { contains: 'Alpha' } }],
        });
        expect(toTaxIdDefectFilter({ search: ' ', conditions: [] }, [])).toEqual({});
    });

    it('has the same keys in both languages', () => {
        const keys = (o: object, p = ''): string[] =>
            Object.entries(o).flatMap(([k, v]) =>
                typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`],
            );
        expect(keys(ru)).toEqual(keys(en));
    });
});
