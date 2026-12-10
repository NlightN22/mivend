import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { createPartnerFixture, journalEvents, type PartnerFixture } from './partner-fixture';

// Real Postgres: visibility of linked counterparties, partial updates and the rows the journal subscriber sees.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_edits');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const create = async (counterpartyId: number, responsible = '1'): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(counterpartyId),
                responsibleAdministratorId: responsible,
            })
        ).id,
    );

describe('linked counterparties follow the counterparty visibility', () => {
    it('hides a counterparty the owner cannot see from the list, the count and the filters', async () => {
        const open = await f.counterparty('Open');
        const secret = await f.counterparty('Secret');
        const p = await create(open);
        await f.links.link(f.ctx, p, secret);
        f.state.hiddenCounterparties = [secret];
        const list = await f.read.counterparties(f.ctx, p, { take: 10 });
        expect(list.items.map(i => i.name)).toEqual(['Open']);
        expect(list.totalItems).toBe(1);
        expect(JSON.stringify(list)).not.toMatch(/Secret|cp-2|770000002/);
        expect((await f.read.get(f.ctx, p))?.counterpartyCount).toBe(1);
        expect((await f.read.list(f.ctx, undefined)).items[0].counterpartyCount).toBe(1);
        const probe = (field: string): Promise<{ totalItems: number }> =>
            f.read.list(f.ctx, {
                filter: { [field]: { contains: field === 'inn' ? '770000002' : 'Secret' } },
            });
        expect((await probe('inn')).totalItems).toBe(0);
        expect((await probe('counterpartyName')).totalItems).toBe(0);
        f.state.hiddenCounterparties = [];
        expect((await probe('counterpartyName')).totalItems).toBe(1);
    });

    it('refuses linking or creating on a counterparty the caller cannot edit', async () => {
        const mine = await f.counterparty('Mine');
        const foreign = await f.counterparty('Foreign');
        const p = await create(mine);
        f.state.unwritableCounterparties = [foreign];
        await expect(f.links.link(f.ctx, p, foreign)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(
            f.write.create(f.ctx, { counterpartyId: String(foreign) }),
        ).rejects.toBeInstanceOf(ForbiddenError);
        expect((await f.read.get(f.ctx, p))?.counterpartyCount).toBe(1);
    });
});

describe('partner partial update', () => {
    it('keeps an inactive status and the owner when the input omits them', async () => {
        const p = await create(await f.counterparty('A'), '1');
        await f.write.update(f.ctx, p, { name: 'A', status: 'inactive' });
        await f.write.update(f.ctx, p, { name: 'Renamed' });
        expect(await f.read.get(f.ctx, p)).toMatchObject({
            name: 'Renamed',
            status: 'inactive',
            responsibleAdministratorId: '1',
        });
    });

    it('clears the owner only on an explicit null and only for the whole-company scope', async () => {
        const p = await create(await f.counterparty('A'), '3');
        f.state.scope = { kind: 'own', administratorId: 3 };
        await expect(
            f.write.update(f.ctx, p, { name: 'A', responsibleAdministratorId: null }),
        ).rejects.toMatchObject({ extensions: { code: 'PARTNER_RESPONSIBLE_OUT_OF_SCOPE' } });
        f.state.scope = { kind: 'all' };
        await f.write.update(f.ctx, p, { name: 'A', responsibleAdministratorId: null });
        expect((await f.read.get(f.ctx, p))?.responsibleAdministratorId).toBeNull();
    });
});

describe('assigning a responsible manager to an unmanaged partner', () => {
    const unmanaged = async (): Promise<number> => {
        const p = await create(await f.counterparty('A'), '3');
        await f.write.update(f.ctx, p, { name: 'A', responsibleAdministratorId: null });
        return p;
    };

    it('lists unmanaged partners by the Not specified member and sets the owner without touching the rest', async () => {
        await create(await f.counterparty('Managed'), '3');
        const p = await unmanaged();
        const list = (): Promise<{ items: { id: number }[] }> =>
            f.read.list(f.ctx, { filter: { responsibleId: { in: [''] } } });
        expect((await list()).items.map(i => Number(i.id))).toEqual([p]);
        await f.write.update(f.ctx, p, { name: 'A', status: 'inactive' });
        journalEvents.length = 0;
        await f.write.update(f.ctx, p, { name: 'A', responsibleAdministratorId: '3' });
        expect(await f.read.get(f.ctx, p)).toMatchObject({
            status: 'inactive',
            responsibleAdministratorId: '3',
        });
        expect(journalEvents).toEqual([
            {
                kind: 'update',
                entity: 'Partner',
                hasDatabaseEntity: true,
                updatedColumns: ['responsibleAdministratorId'],
            },
        ]);
        expect((await list()).items).toEqual([]);
    });

    it('leaves an unmanaged partner to the whole-company scope and refuses a retired one', async () => {
        const p = await unmanaged();
        f.state.scope = { kind: 'own', administratorId: 3 };
        await expect(
            f.write.update(f.ctx, p, { name: 'A', responsibleAdministratorId: '3' }),
        ).rejects.toBeInstanceOf(ForbiddenError);
        f.state.scope = { kind: 'all' };
        await f.dataSource.query(
            `UPDATE "partner" SET "retiredIntoPartnerId" = "id" WHERE "id" = $1`,
            [p],
        );
        await expect(
            f.write.update(f.ctx, p, { name: 'A', responsibleAdministratorId: '3' }),
        ).rejects.toMatchObject({ extensions: { code: 'PARTNER_RETIRED' } });
    });
});

describe('journal-visible writes', () => {
    it('an update and an unlink reach subscribers with the stored row and the changed columns', async () => {
        const c1 = await f.counterparty('One');
        const c2 = await f.counterparty('Two');
        const p = await create(c1);
        await f.links.link(f.ctx, p, c2);
        journalEvents.length = 0;
        await f.write.update(f.ctx, p, { name: 'Renamed', status: 'inactive' });
        expect(journalEvents).toEqual([
            {
                kind: 'update',
                entity: 'Partner',
                hasDatabaseEntity: true,
                updatedColumns: expect.arrayContaining(['name', 'status']),
            },
        ]);
        journalEvents.length = 0;
        await f.links.unlink(f.ctx, p, c2);
        expect(journalEvents).toEqual([
            {
                kind: 'remove',
                entity: 'PartnerCounterparty',
                hasDatabaseEntity: true,
                updatedColumns: [],
            },
        ]);
        await f.dataSource.query(`UPDATE "partner_counterparty" SET "validFrom" = '2020-01-01'`);
        await f.links.link(f.ctx, p, c2);
        await f.dataSource.query(`UPDATE "partner_counterparty" SET "validFrom" = '2020-01-01'`);
        journalEvents.length = 0;
        await f.links.unlink(f.ctx, p, c2);
        expect(journalEvents).toEqual([
            {
                kind: 'update',
                entity: 'PartnerCounterparty',
                hasDatabaseEntity: true,
                updatedColumns: ['validTo'],
            },
        ]);
    });
});
