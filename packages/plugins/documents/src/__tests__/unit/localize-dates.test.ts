import { describe, expect, it } from 'vitest';

import { localizeDates } from '../../templates/localize-dates';

const values = {
    periodFrom: '2027-01-31',
    dataDate: '2027-02-01',
    goodsTextRu: 'Brand A',
    nothing: null,
    rows: { rows: [['2027-01-01 - 2027-01-31', '1200000.00', '5400']] },
};

describe('localizeDates', () => {
    it('prints ISO dates as DD.MM.YYYY for the Russian body, also inside row cells', () => {
        expect(localizeDates(values, 'ru')).toEqual({
            periodFrom: '31.01.2027',
            dataDate: '01.02.2027',
            goodsTextRu: 'Brand A',
            nothing: null,
            rows: { rows: [['01.01.2027 - 31.01.2027', '1200000.00', '5400']] },
        });
    });

    it('leaves figures alone and keeps ISO for English', () => {
        expect(localizeDates(values, 'en')).toBe(values);
        expect(localizeDates({ amount: '1000000.00', percent: '1.5' }, 'ru')).toEqual({
            amount: '1000000.00',
            percent: '1.5',
        });
    });
});
