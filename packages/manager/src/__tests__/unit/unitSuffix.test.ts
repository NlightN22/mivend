import { describe, expect, it } from 'vitest';
import { unitSuffix } from '../../utils/unitSuffix';

describe('unitSuffix', () => {
    it('shows kg for weight and the currency sign otherwise', () => {
        expect(unitSuffix(true, '$', 'kg')).toBe('kg');
        expect(unitSuffix(false, '$', 'kg')).toBe('$');
    });
});
