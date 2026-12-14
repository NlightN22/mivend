import { describe, expect, it } from 'vitest';

import {
    TRADING_POINT_NOT_ACTIVATABLE_CODE,
    assertActivatable,
} from '../../trading-point-usability';

const point = { address: 'Street 1', latitude: 10, longitude: 20, isActive: false };

describe('assertActivatable', () => {
    it('accepts an inactive point with an address and usable coordinates', () => {
        expect(() => assertActivatable(point)).not.toThrow();
    });

    it.each([
        ['an empty address', { address: '  ' }],
        ['no coordinates', { latitude: null, longitude: null }],
        ['the (0, 0) pair', { latitude: 0, longitude: 0 }],
        ['out of range coordinates', { latitude: 95 }],
    ])('refuses %s with the error code', (_, defect) => {
        expect(() => assertActivatable({ ...point, ...defect })).toThrow(
            expect.objectContaining({
                extensions: { code: TRADING_POINT_NOT_ACTIVATABLE_CODE },
            }),
        );
    });
});
