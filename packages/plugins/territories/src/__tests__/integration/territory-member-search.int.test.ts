import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the members list finds a counterparty by name, ERP id or tax number.
let f: Fixture;
let territoryId: number;
let betaErpId: string;

beforeAll(async () => {
    f = await createFixture('territories_member_search');
});

beforeEach(async () => {
    await f.reset();
    territoryId = Number((await f.territory('t', 'dept-1', 'b2b')).id);
    const [a, b] = [await f.counterparty(true), await f.counterparty(true)];
    betaErpId = b.erpId;
    await f.dataSource.query(
        `UPDATE "counterparty" SET "shortName" = 'Alpha Trade', "inn" = '7700001' WHERE "id" = $1`,
        [a.id],
    );
    await f.dataSource.query(
        `UPDATE "counterparty" SET "shortName" = 'Beta', "inn" = '7700002' WHERE "id" = $1`,
        [b.id],
    );
    await f.members.add(f.ctx, territoryId, [Number(a.id), Number(b.id)], '2020-01-01');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const names = async (search: string): Promise<string[]> =>
    (await f.read.members(f.ctx, territoryId, { search })).items.map(i => i.counterpartyName);

describe('territory members search', () => {
    it('matches the name, the ERP id and the tax number, ignoring case', async () => {
        expect(await names('alpha')).toEqual(['Alpha Trade']);
        expect(await names(betaErpId.toUpperCase())).toEqual(['Beta']);
        expect(await names('7700001')).toEqual(['Alpha Trade']);
    });

    it('treats wildcard characters literally and counts the filtered total', async () => {
        expect(await names('%')).toEqual([]);
        expect((await f.read.members(f.ctx, territoryId, { search: '77000' })).totalItems).toBe(2);
    });
});
