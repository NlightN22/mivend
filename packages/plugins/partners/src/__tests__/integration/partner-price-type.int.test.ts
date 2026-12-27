import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerPriceTypeService } from '../../partner-price-type.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the partner price type is set once per change, logged with a reason, and only an allowed active selling type is accepted.
let f: PartnerFixture;
let service: PartnerPriceTypeService;
const ids: Record<string, string> = {};

beforeAll(async () => {
    f = await createPartnerFixture('partners_price_type');
    await f.dataSource.query(
        `CREATE TABLE IF NOT EXISTS price_type (id serial PRIMARY KEY, code varchar, "isActive" boolean DEFAULT true, "isPurchase" boolean DEFAULT false)`,
    );
    const rows: Array<{ id: number; code: string }> = await f.dataSource.query(
        `INSERT INTO price_type (code, "isActive", "isPurchase") VALUES ('wholesale', true, false), ('retail', true, false), ('off', false, false), ('buy', true, true), ('secret', true, false) RETURNING id, code`,
    );
    for (const r of rows) ids[r.code] = String(r.id);
    const priceTypes = { isCodeAllowed: async (_ctx: unknown, code: string) => code !== 'secret' };
    service = new PartnerPriceTypeService(f.connection, f.scopes, f.log, priceTypes as never);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function partner(): Promise<number> {
    const cp = await f.counterparty(`P${Math.random()}`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        responsibleAdministratorId: '1',
    });
    return Number(created.id);
}

const stored = async (id: number): Promise<number | null> =>
    (await f.dataSource.query(`SELECT "priceTypeId" FROM partner WHERE id = $1`, [id]))[0]
        .priceTypeId;
const entries = (id: number): Promise<Array<{ operation: string; reason: string }>> =>
    f.log.list(f.ctx, id, {}).then(r => r.items.filter(i => i.operation === 'price-type-change'));

describe('setting the partner price type', () => {
    it('stores the type and logs the change with its reason; clearing logs again', async () => {
        const p = await partner();
        await service.set(f.ctx, p, ids.wholesale, ' agreed with sales ');
        expect(await stored(p)).toBe(Number(ids.wholesale));
        await service.set(f.ctx, p, null, 'back to the ERP type');
        expect(await stored(p)).toBeNull();
        expect((await entries(p)).map(e => e.reason)).toEqual(
            expect.arrayContaining(['agreed with sales', 'back to the ERP type']),
        );
    });

    it('refuses an empty reason, an unchanged type, and unknown, inactive or purchase types', async () => {
        const p = await partner();
        await expect(service.set(f.ctx, p, ids.wholesale, '  ')).rejects.toThrow();
        await expect(service.set(f.ctx, p, null, 'x')).rejects.toThrow();
        for (const bad of [ids.off, ids.buy, '99999']) {
            await expect(service.set(f.ctx, p, bad, 'x')).rejects.toThrow();
        }
        expect(await stored(p)).toBeNull();
        expect(await entries(p)).toHaveLength(0);
    });

    it('refuses a type the caller may not see', async () => {
        const p = await partner();
        await expect(service.set(f.ctx, p, ids.secret, 'x')).rejects.toThrow();
        expect(await stored(p)).toBeNull();
    });

    it('refuses a partner the caller cannot write', async () => {
        const p = await partner();
        f.state.scope = { kind: 'own', administratorId: 99 } as never;
        await expect(service.set(f.ctx, p, ids.retail, 'x')).rejects.toThrow();
        f.state.scope = { kind: 'all' };
        expect(await stored(p)).toBeNull();
    });

    it('two concurrent identical changes log once and the second is refused', async () => {
        const p = await partner();
        const results = await Promise.allSettled([
            service.set(f.ctx, p, ids.retail, 'a'),
            service.set(f.ctx, p, ids.retail, 'b'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await entries(p)).toHaveLength(1);
    });
});
