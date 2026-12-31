import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerSalesDynamicsService } from '../../partner-sales-dynamics.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres for the partner scope, the open links and the ERP id read; the analytics card service is a double that records what it was asked.
let f: PartnerFixture;
let service: PartnerSalesDynamicsService;
let asked: Array<{ counterpartyErpIds: string[]; contractErpIds: string[] }>;

const range = {
    from: new Date('2026-11-01T00:00:00Z'),
    to: new Date('2026-12-01T00:00:00Z'),
    brandNames: [],
};

beforeAll(async () => {
    f = await createPartnerFixture('partners_sales_dynamics');
    const cards = {
        query: async (
            _ctx: unknown,
            input: { counterpartyErpIds: string[]; contractErpIds: string[] },
        ) => {
            asked.push(input);
            return {
                state: 'OK',
                months: [],
                lineBasis: false,
                currencies: [],
                unresolvedCurrencies: [],
            };
        },
    };
    service = new PartnerSalesDynamicsService(f.connection, f.read, cards as never);
});
beforeEach(async () => {
    await f.reset();
    asked = [];
    f.state.scope = { kind: 'all' };
    f.state.hiddenCounterparties = [];
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function partnerOf(
    name: string,
    extra = 0,
): Promise<{ id: number; counterparties: number[] }> {
    const own = await f.counterparty(`${name} own`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(own),
        name,
        responsibleAdministratorId: '1',
    });
    const counterparties = [own];
    for (let i = 0; i < extra; i++) {
        const more = await f.counterparty(`${name} ${i}`);
        await f.links.link(f.ctx, Number(created.id), more);
        counterparties.push(more);
    }
    return { id: Number(created.id), counterparties };
}

describe('PartnerSalesDynamicsService on real Postgres', () => {
    it('sends the ERP ids of every open counterparty of the partner and nothing of another partner', async () => {
        const a = await partnerOf('A', 1);
        await partnerOf('B');
        const result = (await service.query(f.ctx, a.id, range)) as { partiallyVisible: boolean };
        expect(asked).toHaveLength(1);
        expect(asked[0].counterpartyErpIds).toHaveLength(2);
        expect(asked[0].contractErpIds).toEqual([]);
        expect(result.partiallyVisible).toBe(false);
    });

    it('leaves a hidden counterparty out and says the figures are partial', async () => {
        const a = await partnerOf('A', 1);
        f.state.hiddenCounterparties = [a.counterparties[1]];
        const result = (await service.query(f.ctx, a.id, range)) as { partiallyVisible: boolean };
        expect(asked[0].counterpartyErpIds).toHaveLength(1);
        expect(result.partiallyVisible).toBe(true);
    });

    it('sends no ERP ids for a partner outside the caller scope', async () => {
        const a = await partnerOf('A');
        f.state.scope = { kind: 'own', administratorId: 99 };
        await service.query(f.ctx, a.id, range);
        expect(asked[0].counterpartyErpIds).toEqual([]);
    });
});
