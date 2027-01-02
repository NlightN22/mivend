import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropTestSchema } from 'shared';
import type { TransactionalConnection } from '@vendure/core';
import type { SalesTopSetsInput } from '@mivend/plugin-analytics';

import { TopPartnersService } from '../../top-partners/top-partners.service';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: which counterparties of which partners are handed to the ranking.
let f: PartnerFixture;
let service: TopPartnersService;
const asked: SalesTopSetsInput[] = [];

beforeAll(async () => {
    f = await createPartnerFixture('partners_top_partners');
    const connection = {
        getRepository: (_ctx: unknown, entity: string) => f.dataSource.getRepository(entity),
    } as unknown as TransactionalConnection;
    const ranking = {
        query: vi.fn(async (_ctx: unknown, input: SalesTopSetsInput) => {
            asked.push(input);
            return {
                state: 'OK',
                months: [],
                currencies: [
                    {
                        currency: 'RUB',
                        totalAmount: '10.00',
                        rankedCount: 1,
                        rows: input.sets.map((set, i) => ({
                            setId: set.setId,
                            rank: i + 1,
                            amount: '10.00',
                            monthly: [],
                        })),
                    },
                ],
                unresolvedCurrencies: [],
                partiallyVisible: false,
            };
        }),
    };
    service = new TopPartnersService(connection, f.read, f.scopes, ranking as never);
});
beforeEach(async () => {
    asked.length = 0;
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const input = { from: new Date('2026-02-01T00:00:00Z'), to: new Date('2027-02-01T00:00:00Z') };

async function held(name: string, owner: string): Promise<{ partner: number; cp: number }> {
    const cp = await f.counterparty(`${name} trading`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        name,
        responsibleAdministratorId: '1',
    });
    await setOwner(f.dataSource, Number(created.id), owner);
    return { partner: Number(created.id), cp };
}
const erpIdOf = async (cp: number): Promise<string> =>
    (await f.dataSource.query(`SELECT "erpId" FROM counterparty WHERE id = $1`, [cp]))[0].erpId;

describe('top partners sets', () => {
    it('hands over each visible partner with the counterparties linked today, named by partner', async () => {
        const own = await held('Own', '2');
        const card = await service.query(f.ctx, input);
        expect(asked[0].sets).toEqual([
            { setId: String(own.partner), counterpartyErpIds: [await erpIdOf(own.cp)] },
        ]);
        expect(card.currencies[0].rows[0]).toMatchObject({ partnerName: 'Own', rank: 1 });
    });

    it('leaves out partners outside the partner scope', async () => {
        const own = await held('Own', '2');
        await held('Other', '3');
        f.state.scope = { kind: 'own', administratorId: 2 };
        await service.query(f.ctx, input);
        expect(asked[0].sets.map(s => s.setId)).toEqual([String(own.partner)]);
    });

    it('attributes a counterparty by its current link only, never a closed or future one', async () => {
        const a = await held('A', '2');
        const b = await held('B', '2');
        await f.dataSource.query(
            `UPDATE partner_counterparty SET "validTo" = "validFrom" WHERE "partnerId" = $1`,
            [a.partner],
        );
        await f.dataSource.query(
            `UPDATE partner_counterparty SET "validFrom" = CURRENT_DATE + 30 WHERE "partnerId" = $1`,
            [b.partner],
        );
        await service.query(f.ctx, input);
        expect(asked[0]?.sets ?? []).toEqual([]);
    });

    it('skips a retired partner and a counterparty without an ERP id', async () => {
        const retired = await held('Retired', '2');
        const noErp = await held('NoErp', '2');
        const survivor = await held('Survivor', '2');
        await f.dataSource.query(`UPDATE partner SET "retiredIntoPartnerId" = $2 WHERE id = $1`, [
            retired.partner,
            survivor.partner,
        ]);
        await f.dataSource.query(`UPDATE counterparty SET "erpId" = '' WHERE id = $1`, [noErp.cp]);
        await service.query(f.ctx, input);
        expect(asked[0].sets.map(s => s.setId)).toEqual([String(survivor.partner)]);
    });
});
