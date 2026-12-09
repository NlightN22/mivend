import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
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
    Number((await f.write.create(f.ctx, { name, responsibleAdministratorId: responsible })).id);
const rowsOf = (counterpartyId: number): Promise<PartnerCounterparty[]> =>
    f.dataSource.getRepository(PartnerCounterparty).find({ where: { counterpartyId } });

describe('partner identity', () => {
    it('gives every partner a uuid and a distinct numeric number', async () => {
        const a = await f.write.create(f.ctx, { name: 'A' });
        const b = await f.write.create(f.ctx, { name: 'B' });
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

describe('partner visibility and ownership', () => {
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
        await expect(
            f.write.update(f.ctx, mine, { name: 'Mine', responsibleAdministratorId: '9' }),
        ).rejects.toMatchObject({ extensions: { code: 'PARTNER_RESPONSIBLE_OUT_OF_SCOPE' } });
        await f.write.update(f.ctx, team, { name: 'Team 2', responsibleAdministratorId: '3' });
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
        expect((await f.read.get(f.ctx, a))?.counterpartyCount).toBe(1);
        const list = await f.read.counterparties(f.ctx, a, { take: 10 });
        expect(list.items).toMatchObject([{ counterpartyId: c, name: 'Alpha' }]);
    });
});
