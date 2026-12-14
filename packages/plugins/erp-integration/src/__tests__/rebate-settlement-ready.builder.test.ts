import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import type { RebateSettlementOutbound } from '@mivend/plugin-rebate';

import { RebateSettlementReadyBuilder } from '../rebate-settlement-ready.builder';

const ctx = {} as RequestContext;
const settlement = (patch: Partial<RebateSettlementOutbound> = {}): RebateSettlementOutbound => ({
    settlementUuid: '11111111-1111-4111-8111-111111111111',
    settlementNumber: '1000000001',
    version: 1,
    agreementUuid: '22222222-2222-4222-8222-222222222222',
    agreementNumber: '1000000002',
    partnerUuid: '33333333-3333-4333-8333-333333333333',
    counterpartyErpIds: ['c1', 'c2'],
    recipientErpId: 'c9',
    recipientHasContract: true,
    organizationIds: ['org-1'],
    periodFrom: '2027-01-01',
    periodTo: '2027-03-31',
    currencyCode: 'RUB',
    factBase: 1_000_000,
    ratePercent: '2.0000',
    settledBefore: 0,
    amount: 20_000,
    createdAt: new Date('2027-04-01T00:00:00Z'),
    ...patch,
});

function builder(
    value: RebateSettlementOutbound | null,
    queued = false,
): RebateSettlementReadyBuilder {
    const connection = {
        getRepository: () => ({ query: async () => (queued ? [{ id: 1 }] : []) }),
    };
    return new RebateSettlementReadyBuilder(
        connection as never,
        { load: async () => value } as never,
    );
}

describe('RebateSettlementReadyBuilder', () => {
    it('builds one ready event keyed by the settlement uuid', async () => {
        const result = await builder(settlement()).build(ctx, 'x');
        expect(result.kind).toBe('send');
        if (result.kind !== 'send') return;
        expect(result.events).toHaveLength(1);
        expect(result.events[0].payload).toMatchObject({
            type: 'ready',
            settlementUuid: '11111111-1111-4111-8111-111111111111',
            counterpartyIds: ['c1', 'c2'],
            recipientCounterpartyId: 'c9',
            organizationId: 'org-1',
            amount: 20_000,
            ratePercent: '2.0000',
            createdAt: '2027-04-01T00:00:00.000Z',
        });
    });

    it('records a skip with the reason instead of sending an ambiguous settlement', async () => {
        const noOrg = await builder(settlement({ organizationIds: [] })).build(ctx, 'x');
        const twoOrgs = await builder(settlement({ organizationIds: ['a', 'b'] })).build(ctx, 'x');
        const noCounterparty = await builder(settlement({ counterpartyErpIds: [] })).build(
            ctx,
            'x',
        );
        const noRecipient = await builder(settlement({ recipientErpId: null })).build(ctx, 'x');
        const noContract = await builder(settlement({ recipientHasContract: false })).build(
            ctx,
            'x',
        );
        const missing = await builder(null).build(ctx, 'x');
        for (const result of [noOrg, twoOrgs, noCounterparty, noRecipient, noContract, missing])
            expect(result.kind).toBe('skip');
    });

    it('does not queue a second event for a settlement that is queued or sent', async () => {
        expect((await builder(settlement(), true).build(ctx, 'x')).kind).toBe('noop');
    });
});
