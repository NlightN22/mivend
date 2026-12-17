import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the credit, turnover and territory columns, filters and sorts of the partner list.
let f: PartnerFixture;
let ctx: RequestContext;

beforeAll(async () => {
    f = await createPartnerFixture('partners_list_figures');
});
beforeEach(async () => {
    await f.reset();
    ctx = { ...f.ctx, channel: { defaultCurrencyCode: 'RUB' } } as unknown as RequestContext;
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function partner(
    name: string,
    owner = '1',
): Promise<{ id: number; cp: number; erp: string }> {
    const cp = await f.counterparty(name);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        name,
        responsibleAdministratorId: owner,
    });
    const [{ erpId }] = await f.dataSource.query(`SELECT "erpId" FROM counterparty WHERE id = $1`, [
        cp,
    ]);
    return { id: Number(created.id), cp, erp: erpId };
}

const balance = (cp: number, minor: number, currency = 'RUB'): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO settlement_balance ("counterpartyId", "closingBalance", currency) VALUES ($1, $2, $3)`,
        [String(cp), minor, currency],
    );
const turnover = (erp: string, minor: number, days: number, currency = '643'): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO settlement_turnover_daily VALUES ($1, CURRENT_DATE - $2::int, $3, $4)`,
        [erp, days, currency, minor],
    );

describe('partner list figures', () => {
    it('shows used credit as positive balances per counterparty, in the ledger currency only', async () => {
        const a = await partner('a');
        const extra = await f.counterparty('a2');
        await f.links.link(f.ctx, a.id, extra);
        await balance(a.cp, 1000);
        await balance(extra, -400);
        await balance(a.cp, 99, 'USD');
        const b = await partner('b');
        const { items } = await f.read.list(ctx, {});
        const byId = new Map(items.map(i => [i.id, i]));
        expect(byId.get(a.id)).toMatchObject({ creditUsedMinor: 1000, ledgerCurrency: 'RUB' });
        expect(byId.get(b.id)?.creditUsedMinor).toBeNull();
    });

    it('filters and sorts by credit used, turnover and credit limit', async () => {
        const a = await partner('a');
        const b = await partner('b');
        await balance(a.cp, 500);
        await balance(b.cp, 5000);
        await turnover(a.erp, 700, 10);
        await turnover(a.erp, 300, 400);
        await turnover(b.erp, 100, 5, 'RUB');
        await f.dataSource.query(`UPDATE partner SET "creditLimitAmount" = 90 WHERE id = $1`, [
            a.id,
        ]);
        const ids = async (options: object): Promise<number[]> =>
            (await f.read.list(ctx, options)).items.map(i => i.id);
        expect(await ids({ filter: { creditUsedMinor: { gt: 1000 } } })).toEqual([b.id]);
        expect(await ids({ filter: { turnover12mMinor: { gte: 700 } } })).toEqual([a.id]);
        expect(await ids({ filter: { creditLimitAmount: { gt: 50 } } })).toEqual([a.id]);
        expect(await ids({ sort: { creditUsedMinor: 'DESC' } })).toEqual([b.id, a.id]);
        const { items } = await f.read.list(ctx, { sort: { turnover12mMinor: 'DESC' } });
        expect(items.map(i => i.turnover12mMinor)).toEqual([700, 100]);
    });

    it('filters by territory and lists the open territories', async () => {
        const a = await partner('a');
        const b = await partner('b');
        await f.dataSource.query(
            `INSERT INTO territory (id, "headAdministratorId", name) VALUES (1, '1', 'North'), (2, '1', 'South');
             INSERT INTO partner_territory_member ("partnerId", "territoryId", "validFrom", "validTo")
             VALUES (${a.id}, 1, '2020-01-01', NULL), (${a.id}, 2, '2020-01-01', '2020-06-01'), (${b.id}, 2, '2020-01-01', NULL)`,
        );
        const { items } = await f.read.list(ctx, { filter: { territoryId: { in: ['1'] } } });
        expect(items.map(i => i.id)).toEqual([a.id]);
        expect(items[0].territories).toEqual([{ id: '1', name: 'North' }]);
        const out = await f.read.list(ctx, { filter: { territoryId: { notIn: ['1'] } } });
        expect(out.items.map(i => i.id)).toEqual([b.id]);
    });

    it('counts only counterparties the caller sees and withholds figures from a caller without the right', async () => {
        const a = await partner('a');
        const hidden = await f.counterparty('hidden');
        await f.links.link(f.ctx, a.id, hidden);
        await balance(a.cp, 100);
        await balance(hidden, 900);
        f.state.hiddenCounterparties = [hidden];
        expect((await f.read.get(ctx, a.id))?.creditUsedMinor).toBe(100);
        f.state.hiddenCounterparties = [];
        const noRights = { ...ctx, userHasPermissions: () => false } as unknown as RequestContext;
        expect((await f.read.get(noRights, a.id))?.creditUsedMinor).toBeNull();
        await expect(
            f.read.list(noRights, { filter: { creditUsedMinor: { gt: 0 } } }),
        ).rejects.toThrow();
        await expect(
            f.read.list(noRights, { sort: { turnover12mMinor: 'ASC' } }),
        ).rejects.toThrow();
        await expect(
            f.read.list(noRights, { filter: { territoryId: { in: ['1'] } } }),
        ).rejects.toThrow();
    });

    it('a manager without scope sees no partner and no figure', async () => {
        const a = await partner('a', '1');
        await balance(a.cp, 100);
        f.state.scope = { kind: 'self', administratorId: 5 } as never;
        const { items, totalItems } = await f.read.list(ctx, {
            filter: { creditUsedMinor: { gt: 0 } },
        });
        expect(items).toEqual([]);
        expect(totalItems).toBe(0);
    });

    it('withholds figures in the limited view', async () => {
        const a = await partner('a');
        await balance(a.cp, 100);
        f.state.scope = { kind: 'linked', administratorId: 2 } as never;
        const { items } = await f.read.list(ctx, { filter: { creditUsedMinor: { gt: 0 } } });
        expect(items).toEqual([]);
        const all = await f.read.list(ctx, {});
        expect(all.items[0]).toMatchObject({ creditUsedMinor: null, territories: [] });
    });
});
