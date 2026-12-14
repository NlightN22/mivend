import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/partnerTerms';
import ru from '../../i18n/ru/partnerTerms';

describe('partner terms catalogue', () => {
    it('has the same keys in en and ru', () => {
        expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
        expect(Object.keys(ru.marketingStatus).sort()).toEqual(
            Object.keys(en.marketingStatus).sort(),
        );
    });
});
