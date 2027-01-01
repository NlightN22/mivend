import { describe, expect, it, vi } from 'vitest';
import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { CustomPermission } from '@mivend/plugin-access-control';

import { SalesConcentrationResolver } from '../../sales-concentration/sales-concentration.resolver';

const ctx = {} as RequestContext;
const input = { from: new Date('2026-01-01T00:00:00Z'), to: new Date('2027-01-01T00:00:00Z') };
const card = { state: 'OK', currencies: [] };

const make = (
    ids: string[] | null | Error,
): { service: { query: ReturnType<typeof vi.fn> }; resolver: SalesConcentrationResolver } => {
    const service = { query: vi.fn().mockResolvedValue(card) };
    const scope = {
        visibleCustomerErpIds: vi.fn().mockImplementation(async () => {
            if (ids instanceof Error) throw ids;
            return ids;
        }),
    };
    return { service, resolver: new SalesConcentrationResolver(service as never, scope as never) };
};

describe('SalesConcentrationResolver', () => {
    it('requires the analytics read right', () => {
        const permissions = Reflect.getMetadata(
            PERMISSIONS_METADATA_KEY,
            SalesConcentrationResolver.prototype.ownSalesConcentration,
        );
        expect(permissions).toContain(CustomPermission.ReadAnalytics.Permission);
    });

    it('ranks only the ids of the caller scope', async () => {
        const { service, resolver } = make(['c1']);
        await resolver.ownSalesConcentration(ctx, input);
        expect(service.query.mock.calls[0][1]).toMatchObject({
            counterpartyErpIds: ['c1'],
            allCounterparties: false,
        });
    });

    it('reads without a filter only when every customer is visible', async () => {
        const { service, resolver } = make(null);
        await resolver.ownSalesConcentration(ctx, input);
        expect(service.query.mock.calls[0][1]).toMatchObject({
            counterpartyErpIds: [],
            allCounterparties: true,
        });
    });

    it('answers TOO_LARGE when the scope is over the ceiling and rethrows other errors', async () => {
        const large = await make(new QueryTooLargeError(20_000)).resolver.ownSalesConcentration(
            ctx,
            input,
        );
        expect(large.state).toBe('TOO_LARGE');
        await expect(
            make(new Error('boom')).resolver.ownSalesConcentration(ctx, input),
        ).rejects.toThrow('boom');
    });
});
