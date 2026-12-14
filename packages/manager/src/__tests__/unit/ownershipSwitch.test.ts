import { describe, expect, it } from 'vitest';
import { ownershipArg, toOwnership } from '../../api/ownership';

describe('ownership switch', () => {
    it('sends nothing for all available and reads junk from the URL as all', () => {
        expect(ownershipArg('all')).toBeUndefined();
        expect(ownershipArg('mine')).toBe('mine');
        expect(ownershipArg('team')).toBe('team');
        expect(toOwnership('team')).toBe('team');
        expect(toOwnership('everyone')).toBe('all');
        expect(toOwnership(undefined)).toBe('all');
    });
});
