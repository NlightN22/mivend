import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { similarNameKey } from '../../partner-similar-name';
import { similarNameKeySql } from '../../partner-similar-name-sql';
import { PartnerSimilarNamesWorklistService } from '../../partner-similar-names-worklist.service';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the group key is computed in SQL and must equal similarNameKey.
let f: PartnerFixture;
let worklist: PartnerSimilarNamesWorklistService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_similar_names');
    worklist = new PartnerSimilarNamesWorklistService(
        f.connection,
        f.scopes,
        f.counterpartyService,
    );
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const NAMES = [
    'Alpha Beta',
    '"Alpha beta "OOO',
    'OOO Alpha beta',
    'Beta, Alpha (LLC)',
    'ООО «Ромашка Плюс»',
    'Плюс-Ромашка ИП',
    'ЗАО  "Север"',
    'Ёлка № 5',
    'Inc. Ltd. Alpha',
    'Ooops Alpha',
    'A.O. Alpha',
    'Zeta alpha',
    'zeta Éclair 7',
    'Straße Ärger',
    '',
    '   ',
    'OOO',
    '"ООО" ИП',
    '---',
];

const make = async (
    name: string,
    over: { owner?: string | null; status?: string; extra?: number[] } = {},
): Promise<number> => {
    const own = await f.counterparty(`${name} own`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(own),
        name: name || 'x',
        responsibleAdministratorId: '1',
    });
    const id = Number(created.id);
    for (const extra of over.extra ?? []) await f.links.link(f.ctx, id, extra);
    await setOwner(f.dataSource, id, over.owner === undefined ? '1' : over.owner);
    await f.dataSource.query(`UPDATE partner SET name = $2, status = $3 WHERE id = $1`, [
        id,
        name,
        over.status ?? 'active',
    ]);
    return id;
};
const rows = async (
    args: { filter?: object; take?: number; skip?: number } = {},
): Promise<Array<{ name: string; groupKey: string; groupSize: number }>> =>
    (await worklist.list(f.ctx, args as Parameters<typeof worklist.list>[1])).items;

describe('the group key', () => {
    it('is the same in SQL as in the function on a table of names', async () => {
        const result: Array<{ name: string; key: string }> = await f.dataSource.query(
            `SELECT n AS name, ${similarNameKeySql('n')} AS key FROM unnest($1::text[]) AS n`,
            [NAMES],
        );
        expect(result).toHaveLength(NAMES.length);
        for (const row of result) expect(row.key, row.name).toBe(similarNameKey(row.name));
    });
});

describe('similar name partners', () => {
    it('groups two and three partners across legal-form and word-order variants', async () => {
        await make('Alpha Beta');
        await make('"Beta Alpha" OOO');
        await make('Gamma');
        await make('ООО Ромашка');
        await make('Ромашка, ИП');
        await make('Ромашка');
        await make('Unique name');
        const list = await rows();
        expect(list.map(r => [r.groupKey, r.groupSize, r.name])).toEqual([
            ['alpha beta', 2, 'Alpha Beta'],
            ['alpha beta', 2, '"Beta Alpha" OOO'],
            ['ромашка', 3, 'ООО Ромашка'],
            ['ромашка', 3, 'Ромашка, ИП'],
            ['ромашка', 3, 'Ромашка'],
        ]);
        expect((await worklist.list(f.ctx, {})).totalItems).toBe(5);
    });

    it('leaves out retired and inactive partners and counts the group without them', async () => {
        await make('Delta');
        const inactive = await make('Delta', { status: 'inactive' });
        const retired = await make('Delta OOO');
        const survivor = await make('Delta Survivor');
        await f.dataSource.query(`UPDATE partner SET "retiredIntoPartnerId" = $2 WHERE id = $1`, [
            retired,
            survivor,
        ]);
        expect(await rows()).toEqual([]);
        await make('Delta LLC');
        const list = await rows();
        expect(list.map(r => r.groupSize)).toEqual([2, 2]);
        expect(inactive).toBeGreaterThan(0);
    });

    it('never groups a name that normalises to nothing', async () => {
        await make('OOO');
        await make('"ООО"');
        await make('---');
        expect(await rows()).toEqual([]);
    });

    it('shows the tax ids and counterparties and filters by name, size and manager', async () => {
        const extra = await f.counterparty('Extra');
        const a = await make('Sigma', { extra: [extra] });
        await make('Sigma OOO', { owner: '2' });
        await make('Tau');
        await make('Tau LLC');
        await make('Tau Inc');
        const first = (await worklist.list(f.ctx, { filter: { name: { contains: 'sigma' } } }))
            .items;
        expect(first).toHaveLength(2);
        const withExtra = first.find(i => i.id === a)!;
        expect(withExtra.counterpartyCount).toBe(2);
        expect(withExtra.taxIds).toHaveLength(2);
        const big = await rows({ filter: { groupSize: { gte: 3 } } });
        expect(big.map(r => r.name).sort()).toEqual(['Tau', 'Tau Inc', 'Tau LLC']);
        const owned = await rows({ filter: { responsibleId: { eq: '2' } } });
        expect(owned.map(r => [r.name, r.groupSize])).toEqual([['Sigma OOO', 2]]);
    });

    it('counts a group only over the partners in scope and hides hidden counterparties', async () => {
        await make('Omega', { owner: '1' });
        await make('Omega OOO', { owner: '2' });
        f.state.scope = { kind: 'manager', administratorId: 1 };
        expect(await rows()).toEqual([]);
        await make('Omega Ltd', { owner: '1' });
        expect((await rows()).map(r => [r.name, r.groupSize])).toEqual([
            ['Omega', 2],
            ['Omega Ltd', 2],
        ]);
        f.state.scope = { kind: 'manager' };
        expect(await rows()).toEqual([]);
        f.state.scope = { kind: 'all' };
        expect((await rows()).map(r => r.groupSize)).toEqual([3, 3, 3]);
    });

    it('does not name the tax id of a counterparty the caller cannot see', async () => {
        const hidden = await f.counterparty('Hidden');
        const a = await make('Kappa', { extra: [hidden] });
        await make('Kappa OOO');
        f.state.hiddenCounterparties = [hidden];
        const item = (await worklist.list(f.ctx, {})).items.find(i => i.id === a)!;
        expect(item.counterpartyCount).toBe(1);
        expect(item.taxIds).toHaveLength(1);
    });

    it('pages with a cap of 50 and a stable order', async () => {
        for (let i = 0; i < 30; i++) {
            await make(`Pair ${String(i).padStart(2, '0')}`);
            await make(`Pair ${String(i).padStart(2, '0')} OOO`);
        }
        const first = await worklist.list(f.ctx, { take: 500 });
        expect(first.items).toHaveLength(50);
        expect(first.totalItems).toBe(60);
        const rest = await worklist.list(f.ctx, { skip: 50 });
        expect(rest.items).toHaveLength(10);
        expect(new Set([...first.items, ...rest.items].map(i => i.id)).size).toBe(60);
        expect((await worklist.list(f.ctx, { take: 0 })).items).toEqual([]);
    });
});
