import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerRefusalError } from '../../partner-errors';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the invariants are the exclusion constraint, the open-link index and the service lock.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_links');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partner = async (name: string, responsible = '1'): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(await f.counterparty(`${name} own`)),
                name,
                responsibleAdministratorId: responsible,
            })
        ).id,
    );
const rowsOf = (counterpartyId: number): Promise<PartnerCounterparty[]> =>
    f.dataSource.getRepository(PartnerCounterparty).find({ where: { counterpartyId } });

describe('partner identity', () => {
    it('gives every partner a uuid and a distinct numeric number', async () => {
        const a = await f.write.create(f.ctx, {
            counterpartyId: String(await f.counterparty('A')),
            name: 'A',
        });
        const b = await f.write.create(f.ctx, {
            counterpartyId: String(await f.counterparty('B')),
            name: 'B',
        });
        expect(a.uuid).toMatch(/^[0-9a-f-]{36}$/);
        expect(a.number).toMatch(/^\d+$/);
        expect(a.number).not.toBe(b.number);
    });
});

describe('partner link', () => {
    it('refuses a second partner for a counterparty that has one', async () => {
        const [a, b, c] = [await partner('A'), await partner('B'), await f.counterparty('C')];
        await f.links.link(f.ctx, a, c);
        await expect(f.links.link(f.ctx, b, c)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_COUNTERPARTY_ALREADY_LINKED' },
        });
        await expect(f.links.link(f.ctx, a, c)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_COUNTERPARTY_ALREADY_LINKED' },
        });
        expect(await rowsOf(c)).toHaveLength(1);
    });

    it('lets a counterparty be re-linked after an earlier period was closed, keeping the history', async () => {
        const [a, b, c] = [await partner('A'), await partner('B'), await f.counterparty('C')];
        await f.dataSource
            .getRepository(PartnerCounterparty)
            .save({ partnerId: a, counterpartyId: c, validFrom: '2020-01-01', validTo: null });
        await f.links.unlink(f.ctx, a, c);
        await f.links.link(f.ctx, b, c);
        const rows = await rowsOf(c);
        expect(rows).toHaveLength(2);
        expect(rows.filter(r => r.validTo === null)).toHaveLength(1);
    });

    it('drops a link made and undone the same day instead of keeping an empty period', async () => {
        const [a, c] = [await partner('A'), await f.counterparty('C')];
        await f.links.link(f.ctx, a, c);
        await f.links.unlink(f.ctx, a, c);
        expect(await rowsOf(c)).toHaveLength(0);
        await expect(f.links.unlink(f.ctx, a, c)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_COUNTERPARTY_NOT_LINKED' },
        });
    });

    it('the database itself refuses overlapping periods and a second open link', async () => {
        const [a, b, c] = [await partner('A'), await partner('B'), await f.counterparty('C')];
        const repo = f.dataSource.getRepository(PartnerCounterparty);
        await repo.save({
            partnerId: a,
            counterpartyId: c,
            validFrom: '2020-01-01',
            validTo: '2021-01-01',
        });
        await expect(
            repo.save({ partnerId: b, counterpartyId: c, validFrom: '2020-06-01', validTo: null }),
        ).rejects.toThrow(/EXC_partner_counterparty_overlap/);
        await repo.save({
            partnerId: b,
            counterpartyId: c,
            validFrom: '2021-01-01',
            validTo: null,
        });
        await expect(
            repo.save({ partnerId: a, counterpartyId: c, validFrom: '2030-01-01', validTo: null }),
        ).rejects.toThrow();
    });

    it('concurrent links of one counterparty to different partners leave exactly one owner', async () => {
        const partners = await Promise.all(['A', 'B', 'C', 'D', 'E', 'F'].map(n => partner(n)));
        const c = await f.counterparty('Contested');
        const results = await Promise.allSettled(partners.map(p => f.links.link(f.ctx, p, c)));
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results.filter(x => x.status === 'rejected')) {
            expect((r as PromiseRejectedResult).reason).toMatchObject({
                extensions: { code: 'PARTNER_COUNTERPARTY_ALREADY_LINKED' },
            });
        }
        expect((await rowsOf(c)).filter(r => r.validTo === null)).toHaveLength(1);
    });
});

describe('partner create', () => {
    const create = (counterpartyId: number, name?: string): ReturnType<typeof f.write.create> =>
        f.write.create(f.ctx, { counterpartyId: String(counterpartyId), name });

    it('creates the partner and its first open link together, named after the counterparty by default', async () => {
        const c = await f.counterparty('Alpha');
        const created = await create(c);
        expect(created.name).toBe('Alpha');
        const open = (await rowsOf(c)).filter(r => r.validTo === null);
        expect(open).toMatchObject([{ partnerId: Number(created.id) }]);
        expect((await f.read.get(f.ctx, Number(created.id)))?.counterpartyCount).toBe(1);
    });

    it('refuses a counterparty that already has a partner and leaves no extra partner behind', async () => {
        const c = await f.counterparty('Alpha');
        await create(c);
        await expect(create(c, 'Second')).rejects.toMatchObject({
            extensions: { code: 'PARTNER_COUNTERPARTY_ALREADY_LINKED' },
        });
        expect((await f.read.list(f.ctx, undefined)).totalItems).toBe(1);
    });

    it('refuses an unknown counterparty', async () => {
        await expect(create(9999)).rejects.toThrow();
    });

    it('concurrent creates for one counterparty yield exactly one partner', async () => {
        const c = await f.counterparty('Contested');
        const results = await Promise.allSettled([1, 2, 3, 4, 5, 6].map(n => create(c, `P${n}`)));
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results.filter(x => x.status === 'rejected')) {
            expect((r as PromiseRejectedResult).reason).toMatchObject({
                extensions: { code: 'PARTNER_COUNTERPARTY_ALREADY_LINKED' },
            });
        }
        expect((await f.read.list(f.ctx, undefined)).totalItems).toBe(1);
        expect((await rowsOf(c)).filter(r => r.validTo === null)).toHaveLength(1);
    });
});

describe('partner unlink keeps one counterparty', () => {
    it('refuses unlinking the last counterparty', async () => {
        const c = await f.counterparty('Only');
        const p = Number((await f.write.create(f.ctx, { counterpartyId: String(c) })).id);
        await expect(f.links.unlink(f.ctx, p, c)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_LAST_COUNTERPARTY' },
        });
        expect((await rowsOf(c)).filter(r => r.validTo === null)).toHaveLength(1);
    });

    it('concurrent unlinks of both counterparties leave one', async () => {
        const c1 = await f.counterparty('One');
        const c2 = await f.counterparty('Two');
        const p = Number((await f.write.create(f.ctx, { counterpartyId: String(c1) })).id);
        await f.links.link(f.ctx, p, c2);
        const results = await Promise.allSettled([
            f.links.unlink(f.ctx, p, c1),
            f.links.unlink(f.ctx, p, c2),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect((await f.read.get(f.ctx, p))?.counterpartyCount).toBe(1);
    });
});

describe('partner status', () => {
    it('starts active, filters by status and refuses an unknown value', async () => {
        const c1 = await f.counterparty('One');
        const p = Number((await f.write.create(f.ctx, { counterpartyId: String(c1) })).id);
        expect((await f.read.get(f.ctx, p))?.status).toBe('active');
        await f.write.update(f.ctx, p, { name: 'One', status: 'inactive' });
        const inactive = await f.read.list(f.ctx, { filter: { status: { eq: 'inactive' } } });
        expect(inactive.items.map(i => i.id)).toEqual([p]);
        await expect(f.write.update(f.ctx, p, { name: 'One', status: 'x' })).rejects.toBeInstanceOf(
            PartnerRefusalError,
        );
    });
});

describe('partner visibility and ownership', () => {
    it('a head creates a partner for a subordinate although the id arrives decoded as a number', async () => {
        const counterpartyId = String(await f.counterparty('Decoded'));
        f.state.scope = { kind: 'department', administratorId: 3, teamManagerIds: ['4'] };
        const create = (responsibleAdministratorId: unknown): Promise<unknown> =>
            f.write.createManual(f.ctx, {
                counterpartyId,
                responsibleAdministratorId: responsibleAdministratorId as string,
            });
        await expect(create(9)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RESPONSIBLE_OUT_OF_SCOPE' },
        });
        await expect(create(4)).resolves.toMatchObject({ id: expect.anything() });
    });

    it('a manager sees and edits only owned or subtree partners and cannot hand one outside the team', async () => {
        const mine = await partner('Mine', '3');
        const team = await partner('Team', '4');
        const foreign = await partner('Foreign', '9');
        f.state.scope = { kind: 'department', administratorId: 3, teamManagerIds: ['4'] };
        expect((await f.read.list(f.ctx, undefined)).items.map(p => p.name).sort()).toEqual([
            'Mine',
            'Team',
        ]);
        expect(await f.read.get(f.ctx, foreign)).toBeNull();
        await expect(f.write.update(f.ctx, foreign, { name: 'X' })).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        await expect(f.owners.change(f.ctx, mine, '9', null)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RESPONSIBLE_OUT_OF_SCOPE' },
        });
        await f.owners.change(f.ctx, team, '3', null);
        await f.write.update(f.ctx, team, { name: 'Team 2' });
        f.state.scope = { kind: 'own', administratorId: 3 };
        expect((await f.read.list(f.ctx, undefined)).items.map(p => p.name).sort()).toEqual([
            'Mine',
            'Team 2',
        ]);
    });

    it('lists the counterparties of a partner by reference with the count', async () => {
        const a = await partner('A');
        const c = await f.counterparty('Alpha');
        await f.links.link(f.ctx, a, c);
        expect((await f.read.get(f.ctx, a))?.counterpartyCount).toBe(2);
        const list = await f.read.counterparties(f.ctx, a, { take: 10 });
        expect(list.items.map(item => item.counterpartyId)).toEqual([expect.any(Number), c]);
        expect(list.items.map(item => item.name)).toEqual(['A own', 'Alpha']);
        expect(list.items.map(item => item.isActive)).toEqual([true, true]);
        await f.dataSource.query('UPDATE counterparty SET "isActive" = false WHERE id = $1', [c]);
        const closed = await f.read.counterparties(f.ctx, a, { take: 10 });
        expect(closed.items.map(item => item.isActive)).toEqual([true, false]);
    });

    it('searches the partner counterparties by name or tax id and pages the match', async () => {
        const a = await partner('A');
        const c = await f.counterparty('Alpha Trade');
        const d = await f.counterparty('Beta');
        await f.links.link(f.ctx, a, c);
        await f.links.link(f.ctx, a, d);
        await f.dataSource.query('UPDATE counterparty SET inn = $2 WHERE id = $1', [
            d,
            '7712345678',
        ]);
        const byName = await f.read.counterparties(f.ctx, a, { search: ' alpha ' });
        expect(byName.items.map(item => item.counterpartyId)).toEqual([c]);
        const byTaxId = await f.read.counterparties(f.ctx, a, { search: '77123', take: 1 });
        expect(byTaxId).toMatchObject({ totalItems: 1, items: [{ counterpartyId: d }] });
        expect((await f.read.counterparties(f.ctx, a, { search: 'zzz' })).totalItems).toBe(0);
        expect((await f.read.counterparties(f.ctx, a, { search: '  ' })).totalItems).toBe(3);
        expect((await f.read.counterparties(f.ctx, a, { search: '%' })).totalItems).toBe(0);
        expect((await f.read.counterparties(f.ctx, a, { search: '_' })).totalItems).toBe(0);
    });
});
