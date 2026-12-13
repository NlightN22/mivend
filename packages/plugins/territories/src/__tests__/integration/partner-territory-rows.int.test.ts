import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the rows list partners with the counterparties behind them, searched by either side.
let f: Fixture;
let territoryId: number;
let alpha: number;
let beta: number;
let alphaErp: string;

const names = async (search?: string): Promise<string[]> =>
    (await f.partners.read.byTerritory(f.ctx, territoryId, { search })).items.map(
        i => i.partnerName ?? '-',
    );

beforeAll(async () => {
    f = await createFixture('territories_partner_rows', { mirror: false });
});

beforeEach(async () => {
    await f.reset();
    f.partners.scope.all = true;
    f.partners.scope.administratorIds = [];
    territoryId = Number((await f.territory('t', 'dept-1', 'b2b')).id);
    alpha = Number((await f.partners.partner('Alpha Group', '7')).id);
    beta = Number((await f.partners.partner('Beta Group', '8')).id);
    const [c1, c2, c3] = [
        await f.counterparty(true),
        await f.counterparty(true),
        await f.counterparty(true),
    ];
    alphaErp = c1.erpId;
    await f.dataSource.query(
        `UPDATE "counterparty" SET "shortName" = 'Zeta Trade', "inn" = '7700001' WHERE "id" = $1`,
        [c1.id],
    );
    await f.dataSource.query(
        `UPDATE "counterparty" SET "shortName" = 'Acme Shop', "inn" = '7700002' WHERE "id" = $1`,
        [c2.id],
    );
    await f.dataSource.query(
        `UPDATE "counterparty" SET "shortName" = 'Other', "inn" = '7700003' WHERE "id" = $1`,
        [c3.id],
    );
    await f.partners.link(alpha, Number(c1.id));
    await f.partners.link(alpha, Number(c2.id));
    await f.partners.link(beta, Number(c3.id));
    await f.partners.members.add(f.ctx, territoryId, [alpha, beta]);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory partner rows', () => {
    it('lists each partner once with its counterparties by name and the count', async () => {
        const { items, totalItems } = await f.partners.read.byTerritory(
            f.ctx,
            territoryId,
            undefined,
        );
        expect(totalItems).toBe(2);
        const row = items.find(i => i.partnerName === 'Alpha Group');
        expect(row).toMatchObject({ visibleCounterpartyCount: 2, hiddenCounterpartyCount: 0 });
        expect(row?.counterparties.map(c => c.name)).toEqual(['Acme Shop', 'Zeta Trade']);
        expect(row?.counterparties[1]).toMatchObject({ inn: '7700001', erpId: alphaErp });
    });

    it('finds a partner by name, number, and by the name, ERP id or tax number of a counterparty behind it', async () => {
        expect(await names('alpha')).toEqual(['Alpha Group']);
        expect(await names(alphaErp.toUpperCase())).toEqual(['Alpha Group']);
        expect(await names('7700003')).toEqual(['Beta Group']);
        expect(await names('acme')).toEqual(['Alpha Group']);
        const number = (await f.partners.read.byTerritory(f.ctx, territoryId, undefined)).items[0]
            .partnerNumber;
        expect(await names(number ?? 'none')).toContain('Alpha Group');
        expect(await names('%')).toEqual([]);
        expect(
            (await f.partners.read.byTerritory(f.ctx, territoryId, { search: '7700' })).totalItems,
        ).toBe(2);
    });

    it('does not count a counterparty whose link ended before today', async () => {
        await f.dataSource.query(
            `UPDATE "partner_counterparty" SET "validFrom" = '2020-01-01', "validTo" = '2021-01-01' WHERE "partnerId" = $1`,
            [beta],
        );
        const row = (await f.partners.read.byTerritory(f.ctx, territoryId, undefined)).items.find(
            i => i.partnerName === 'Beta Group',
        );
        expect(row).toMatchObject({ visibleCounterpartyCount: 0, hiddenCounterpartyCount: 0 });
        expect(row?.counterparties).toEqual([]);
    });

    it('masks a partner outside the partner scope: no name, no counterparties, not found by either side', async () => {
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['7'];
        const { items } = await f.partners.read.byTerritory(f.ctx, territoryId, undefined);
        const hidden = items.find(i => i.partnerName === null);
        expect(hidden).toMatchObject({
            partnerNumber: null,
            counterparties: [],
            visibleCounterpartyCount: null,
            hiddenCounterpartyCount: null,
        });
        expect(items.find(i => i.partnerName === 'Alpha Group')?.counterparties).toHaveLength(2);
        expect(await names('Beta')).toEqual([]);
        expect(await names('7700003')).toEqual([]);
        expect(await names('7700001')).toEqual(['Alpha Group']);
    });

    it('lists only the counterparties the caller may read and counts the rest as hidden', async () => {
        const alphaRows = async (): Promise<{
            names: string[];
            visible: number | null;
            hidden: number | null;
        }> => {
            const row = (
                await f.partners.read.byTerritory(f.ctx, territoryId, undefined)
            ).items.find(i => i.partnerName === 'Alpha Group');
            return {
                names: row?.counterparties.map(c => c.name) ?? [],
                visible: row?.visibleCounterpartyCount ?? null,
                hidden: row?.hiddenCounterpartyCount ?? null,
            };
        };
        const [acme] = await f.dataSource.query(
            `SELECT id FROM "counterparty" WHERE "shortName" = 'Acme Shop'`,
        );
        f.state.visible = [Number(acme.id)];
        expect(await alphaRows()).toEqual({ names: ['Acme Shop'], visible: 1, hidden: 1 });
        expect(await names('Zeta')).toEqual([]);
        expect(await names('7700001')).toEqual([]);
        expect(await names('Acme')).toEqual(['Alpha Group']);
        f.state.visible = [];
        expect(await alphaRows()).toEqual({ names: [], visible: 0, hidden: 2 });
        expect(await names('Acme')).toEqual([]);
        expect(await names('Alpha')).toEqual(['Alpha Group']);
    });

    it('shows no counterparty details to a caller without the counterparty right', async () => {
        const ctx = { userHasPermissions: () => false } as unknown as RequestContext;
        const { items } = await f.partners.read.byTerritory(ctx, territoryId, undefined);
        const row = items.find(i => i.partnerName === 'Alpha Group');
        expect(row).toMatchObject({
            counterparties: [],
            visibleCounterpartyCount: 0,
            hiddenCounterpartyCount: 2,
        });
        const found = await f.partners.read.byTerritory(ctx, territoryId, { search: '7700001' });
        expect(found.totalItems).toBe(0);
    });

    it('returns at most 20 counterparties per partner with the full count', async () => {
        for (let i = 0; i < 22; i += 1) {
            const c = await f.counterparty(true);
            await f.partners.link(beta, Number(c.id));
        }
        const row = (await f.partners.read.byTerritory(f.ctx, territoryId, undefined)).items.find(
            i => i.partnerName === 'Beta Group',
        );
        expect(row?.visibleCounterpartyCount).toBe(23);
        expect(row?.counterparties).toHaveLength(20);
    });
});
