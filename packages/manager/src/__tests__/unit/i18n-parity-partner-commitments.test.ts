import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/partnerCommitments';
import ru from '../../i18n/ru/partnerCommitments';

describe('partner commitments catalogue', () => {
    it('has the same keys in en and ru', () => {
        expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
    });
});
