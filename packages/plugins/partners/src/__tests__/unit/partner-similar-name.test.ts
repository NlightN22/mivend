import { describe, expect, it } from 'vitest';

import { similarNameKey } from '../../partner-similar-name';

describe('similarNameKey', () => {
    it.each([
        ['Alpha Beta', 'alpha beta'],
        ['"Alpha beta "OOO', 'alpha beta'],
        ['OOO Alpha beta', 'alpha beta'],
        ['Beta, Alpha (LLC)', 'alpha beta'],
        ['ООО «Ромашка Плюс»', 'плюс ромашка'],
        ['Плюс-Ромашка ИП', 'плюс ромашка'],
        ['ЗАО  "Север"', 'север'],
        ['Inc. Ltd. Alpha', 'alpha'],
        ['Alpha 2 Beta', '2 alpha beta'],
        ['Ooops Alpha', 'alpha ooops'],
        ['A.O. Alpha', 'a alpha o'],
        ['', ''],
        ['   ', ''],
        ['OOO', ''],
        ['"ООО" ИП', ''],
        ['---', ''],
    ])('%j -> %j', (name, key) => {
        expect(similarNameKey(name)).toBe(key);
    });

    it('is order independent and idempotent', () => {
        const key = similarNameKey('Gamma Alpha OOO Beta');
        expect(key).toBe('alpha beta gamma');
        expect(similarNameKey(key)).toBe(key);
    });
});
