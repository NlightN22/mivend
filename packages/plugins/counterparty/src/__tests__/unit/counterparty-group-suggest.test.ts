import { describe, expect, it } from 'vitest';

import { encodeGroupToken } from '../../counterparty-group-suggest';

describe('encodeGroupToken', () => {
    it('keeps the id before the first colon, escaping a colon or percent inside it', () => {
        expect(encodeGroupToken('g-1', 'Root / Leaf (2)')).toBe('g-1:Root / Leaf (2)');
        expect(encodeGroupToken('a:b%', 'Path: x')).toBe('a%3Ab%25:Path: x');
    });
});
