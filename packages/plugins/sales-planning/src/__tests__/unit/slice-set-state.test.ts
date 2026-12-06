import { describe, expect, it } from 'vitest';

import { assertSetsApproved } from '../../slice-set-state';

const set = (code: string, status: string): never => ({ code, status }) as never;

describe('assertSetsApproved', () => {
    it('accepts approved sets', () => {
        expect(() => assertSetsApproved([set('a', 'approved')])).not.toThrow();
    });

    it('names every set that is still a draft', () => {
        expect(() => assertSetsApproved([set('a', 'approved'), set('b', 'draft')])).toThrow(/: b$/);
    });
});
