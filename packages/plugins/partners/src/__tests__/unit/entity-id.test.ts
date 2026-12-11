import { describe, expect, it } from 'vitest';

import { entityId } from '../../entity-id';

describe('entityId', () => {
    it('accepts a positive integer as a string or a number', () => {
        expect(entityId('42')).toBe(42);
        expect(entityId(7)).toBe(7);
    });

    it.each(['abc', '', ' 5', '1e3', '1.5', '-3', '0', '0x10', '99999999999999999999'])(
        'refuses %j before it can reach a database integer cast',
        value => {
            expect(() => entityId(value)).toThrow('Invalid id');
        },
    );
});
