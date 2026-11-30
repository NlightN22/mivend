import { describe, it, expect, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SkippedOrderLookup } from '../../handlers/skipped-order.lookup';
import { RETENTION_SKIP_REASON } from '../../handlers/order-skip-reasons';

const rows = vi.hoisted(() => ({ value: [] as unknown[] }));
vi.mock('shared', () => ({ ctxQueryBounded: async () => rows.value }));

const lookup = new SkippedOrderLookup({} as never);
const ctx = {} as RequestContext;
const skip = (entity_id: string, version: string) => ({
    entity_id,
    version,
    status: 'processed',
    outcome: 'noop',
    outcome_reason: `order-changed ${entity_id}: ${RETENTION_SKIP_REASON}`,
});

describe('SkippedOrderLookup', () => {
    it('reports an order whose newest processed order-changed event is the retention skip', async () => {
        rows.value = [skip('a', '2')];
        expect(await lookup.skippedAsExpired(ctx, ['a'])).toEqual(new Set(['a']));
    });

    it('does not report an order a newer event may have created, or another noop reason', async () => {
        rows.value = [
            skip('a', '2'),
            { entity_id: 'a', version: '3', outcome: 'applied', outcome_reason: null },
            { entity_id: 'b', version: '1', outcome: 'noop', outcome_reason: 'other reason' },
        ];
        expect(await lookup.skippedAsExpired(ctx, ['a', 'b'])).toEqual(new Set());
    });

    it('does not report an order while a newer or equal order-changed row is still waiting', async () => {
        rows.value = [
            skip('a', '1'),
            {
                entity_id: 'a',
                version: '2',
                status: 'pending',
                outcome: null,
                outcome_reason: null,
            },
            skip('b', '1'),
            { entity_id: 'b', version: '1', status: 'failed', outcome: null, outcome_reason: null },
        ];
        expect(await lookup.skippedAsExpired(ctx, ['a', 'b'])).toEqual(new Set());
    });

    it('does not query for an empty list', async () => {
        rows.value = [skip('a', '1')];
        expect(await lookup.skippedAsExpired(ctx, [])).toEqual(new Set());
    });
});
