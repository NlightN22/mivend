import { describe, expect, it } from 'vitest';

import { sliceSetBadge } from '../../utils/sliceSetState';

const approval = (status: string): never =>
    ({ number: '1', status, comment: null, decidedAt: null }) as never;

describe('sliceSetBadge', () => {
    it('shows an approved set as approved whatever the last request says', () => {
        expect(sliceSetBadge({ status: 'approved', approval: approval('approved') })).toBe(
            'approved',
        );
    });

    it('shows a draft by its latest request', () => {
        expect(sliceSetBadge({ status: 'draft', approval: null })).toBe('draft');
        expect(sliceSetBadge({ status: 'draft', approval: approval('pending') })).toBe('pending');
        expect(sliceSetBadge({ status: 'draft', approval: approval('rejected') })).toBe('rejected');
        expect(sliceSetBadge({ status: 'draft', approval: approval('stale') })).toBe('stale');
        expect(sliceSetBadge({ status: 'draft', approval: approval('returned') })).toBe('returned');
    });
});
