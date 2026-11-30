import { UserInputError } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { entityId } from '../../entity-id';

describe('entityId', () => {
    it('accepts a positive integer id', () => {
        expect(entityId('42')).toBe(42);
        expect(entityId(7)).toBe(7);
    });

    it.each(['abc', '', '1.5', '0', '-3', 'NaN'])('refuses %j as a user input error', value => {
        expect(() => entityId(value)).toThrow(UserInputError);
    });
});
