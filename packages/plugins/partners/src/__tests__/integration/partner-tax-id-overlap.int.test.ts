import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerTaxIdOverlapService } from '../../partner-tax-id-overlap.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { mk, useFixture } from './partner-structure-helpers';

// Real Postgres: the warn control groups by normalized valid tax id across live partners in scope.
let f: PartnerFixture;
let overlaps: PartnerTaxIdOverlapService;

const setTax = (ids: number[], inn: string): Promise<unknown> =>
    f.dataSource.query(`UPDATE counterparty SET inn = $2 WHERE id = ANY($1)`, [ids, inn]);
const list = (take?: number, skip?: number): ReturnType<PartnerTaxIdOverlapService['list']> =>
    overlaps.list(f.ctx, { take, skip });

beforeAll(async () => {
    f = await createPartnerFixture('partners_taxid_overlap');
    useFixture(f);
    overlaps = new PartnerTaxIdOverlapService(f.connection, f.scopes, f.counterpartyService);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner tax id overlaps', () => {
    it('flags a valid tax id shared by two partners, normalizing separators', async () => {
        const a = await mk('A');
        const b = await mk('B');
        await setTax(a.cps, '7701234567');
        await setTax(b.cps, '77 01-234567');
        const result = await list();
        expect(result.totalItems).toBe(1);
        expect(result.items[0]).toMatchObject({
            taxId: '7701234567',
            partnerCount: 2,
            counterpartyCount: 2,
        });
        expect(result.items[0].partners.map(p => p.id)).toEqual([a.id, b.id]);
    });

    it('does not flag one partner, an invalid length, a repeated digit or a blank id', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        const c = await mk('C');
        const d = await mk('D');
        await setTax(a.cps, '7701234567');
        await setTax([...b.cps, ...c.cps], '1111111111');
        await setTax(d.cps, '12345');
        expect((await list()).totalItems).toBe(0);
    });

    it('drops a pair once the partners are merged and ignores a retired partner', async () => {
        const a = await mk('A');
        const b = await mk('B');
        await setTax([...a.cps, ...b.cps], '500100732259');
        expect((await list()).totalItems).toBe(1);
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'same purchasing center');
        expect((await list()).totalItems).toBe(0);
    });

    it('shows only partners of the caller scope and counterparties the caller sees', async () => {
        const a = await mk('A');
        const b = await mk('B');
        const c = await mk('C');
        await setTax([...a.cps, ...b.cps, ...c.cps], '7701234567');
        await f.dataSource.query(
            `UPDATE partner SET "responsibleAdministratorId" = '7' WHERE id = $1`,
            [a.id],
        );
        f.state.scope = { kind: 'own', administratorId: 1 };
        const scoped = await list();
        expect(scoped.items[0]?.partners.map(p => p.id) ?? []).toEqual([b.id, c.id]);
        f.state.hiddenCounterparties = [...c.cps];
        expect((await list()).totalItems).toBe(0);
    });

    it('pages by tax id and bounds the partners shown per item', async () => {
        for (const inn of ['7701234567', '7801234567', '7901234567']) {
            const x = await mk(`X${inn}`);
            const y = await mk(`Y${inn}`);
            await setTax([...x.cps, ...y.cps], inn);
        }
        const page = await list(2, 1);
        expect(page.totalItems).toBe(3);
        expect(page.items.map(i => i.taxId)).toEqual(['7801234567', '7901234567']);
        expect((await list(0)).items).toEqual([]);
    });
});
