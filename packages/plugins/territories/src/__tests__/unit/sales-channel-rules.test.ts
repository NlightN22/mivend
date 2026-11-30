import { describe, expect, it } from 'vitest';

import { assertChannelName, CHANNEL_NAME_MAX, likeTerm } from '../../sales-channel-rules';

describe('assertChannelName', () => {
    it('trims and collapses inner spaces', () => {
        expect(assertChannelName('  Online   retail ')).toBe('Online retail');
    });

    it('refuses an empty or too long name', () => {
        expect(() => assertChannelName('   ')).toThrow(/needs a name/);
        expect(() => assertChannelName('x'.repeat(CHANNEL_NAME_MAX + 1))).toThrow(/at most/);
        expect(assertChannelName('x'.repeat(CHANNEL_NAME_MAX))).toHaveLength(CHANNEL_NAME_MAX);
    });
});

describe('likeTerm', () => {
    it('escapes the wildcard characters', () => {
        expect(likeTerm('a%b_c\\')).toBe('%a\\%b\\_c\\\\%');
    });
});
