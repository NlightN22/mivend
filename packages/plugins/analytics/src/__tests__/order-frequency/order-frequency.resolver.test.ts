import { describe, expect, it, vi } from 'vitest';
import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { CustomPermission } from '@mivend/plugin-access-control';

import { OrderFrequencyResolver } from '../../order-frequency/order-frequency.resolver';

const ctx = {} as RequestContext;
const input = { from: new Date('2026-01-01T00:00:00Z'), to: new Date('2027-01-01T00:00:00Z') };

const make = (
    ids: string[] | null | Error,
): { service: { query: ReturnType<typeof vi.fn> }; resolver: OrderFrequencyResolver } => {
    const service = { query: vi.fn().mockResolvedValue({ state: 'OK' }) };
    const scope = {
        visibleCustomerErpIds: vi.fn().mockImplementation(async () => {
            if (ids instanceof Error) throw ids;
            return ids;
        }),
    };
    return { service, resolver: new OrderFrequencyResolver(service as never, scope as never) };
};

describe('OrderFrequencyResolver', () => {
    it('requires the analytics read right', () => {
        expect(
            Reflect.getMetadata(
                PERMISSIONS_METADATA_KEY,
                OrderFrequencyResolver.prototype.ownOrderFrequency,
            ),
        ).toContain(CustomPermission.ReadAnalytics.Permission);
    });

    it('reads only the caller scope, and everyone only when nothing restricts the caller', async () => {
        const scoped = make(['c1']);
        await scoped.resolver.ownOrderFrequency(ctx, input);
        expect(scoped.service.query.mock.calls[0][1]).toMatchObject({
            counterpartyErpIds: ['c1'],
            allCounterparties: false,
        });
        const all = make(null);
        await all.resolver.ownOrderFrequency(ctx, input);
        expect(all.service.query.mock.calls[0][1]).toMatchObject({ allCounterparties: true });
    });

    it('answers TOO_LARGE over the scope ceiling and rethrows other errors', async () => {
        const large = await make(new QueryTooLargeError(20_000)).resolver.ownOrderFrequency(
            ctx,
            input,
        );
        expect(large.state).toBe('TOO_LARGE');
        await expect(
            make(new Error('boom')).resolver.ownOrderFrequency(ctx, input),
        ).rejects.toThrow('boom');
    });
});
