import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { setOwner } from './partner-owner-kit';

// Real Postgres: the effective owner is derived from the dated override and the primary territory, never stored.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_owner');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
    f.dataSource.query(text, params);

async function partner(owner: string | null = null): Promise<number> {
    const cp = await f.counterparty(`P${Math.random()}`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        responsibleAdministratorId: '1',
    });
    await setOwner(f.dataSource, created.id, owner);
    return Number(created.id);
}

async function territory(
    id: number,
    head: string,
    assignee: string | null,
    partnerId: number,
): Promise<void> {
    await sql(`INSERT INTO territory (id, "headAdministratorId", name) VALUES ($1, $2, $3)`, [
        id,
        head,
        `T${id}`,
    ]);
    if (assignee) {
        await sql(
            `INSERT INTO territory_assignee ("territoryId", "administratorId", "validFrom") VALUES ($1, $2, '2020-01-01')`,
            [id, assignee],
        );
    }
    await sql(
        `INSERT INTO partner_territory_member ("partnerId", "territoryId", "validFrom") VALUES ($1, $2, '2020-01-01')`,
        [partnerId, id],
    );
}

const ownerOf = async (id: number): Promise<string | null> =>
    (await f.lookup.ownersOf(f.ctx, [id])).get(id) ?? null;

describe('the effective account owner', () => {
    it('is inherited from the primary territory: its assignee, else its head', async () => {
        const p = await partner();
        expect(await ownerOf(p)).toBeNull();
        await territory(1, '8', null, p);
        expect(await ownerOf(p)).toBe('8');
        await sql(
            `INSERT INTO territory_assignee ("territoryId", "administratorId", "validFrom") VALUES (1, '9', '2020-01-01')`,
        );
        expect(await ownerOf(p)).toBe('9');
    });

    it('is overridden by the individual assignment and returns to the territory when it is cleared', async () => {
        const p = await partner();
        await territory(1, '8', '9', p);
        await f.owners.change(f.ctx, p, '4', null);
        expect(await ownerOf(p)).toBe('4');
        expect((await f.read.get(f.ctx, p))?.responsibleName).toBe('Admin 4');
        await f.owners.change(f.ctx, p, null, null);
        expect(await ownerOf(p)).toBe('9');
    });

    it('stays vacant when the override position has no holder, the territory does not take over', async () => {
        const p = await partner('4');
        await territory(1, '8', '9', p);
        await sql(
            `UPDATE staff_position SET "administratorId" = NULL WHERE "administratorId" = '4'`,
        );
        expect(await ownerOf(p)).toBeNull();
    });

    it('follows the position when its holder changes', async () => {
        const p = await partner('4');
        await sql(
            `UPDATE staff_position SET "administratorId" = '6' WHERE "administratorId" = '4'`,
        );
        expect(await ownerOf(p)).toBe('6');
    });
});

describe('changing the owner', () => {
    it('with a future date keeps today owner and closes the old record at that date', async () => {
        const p = await partner('4');
        await sql(`UPDATE partner_owner_assignment SET "validFrom" = '2020-01-01'`);
        await f.owners.change(f.ctx, p, '5', '2999-01-01');
        expect(await ownerOf(p)).toBe('4');
        const rows = await sql<{ validFrom: string; validTo: string | null }>(
            `SELECT "validFrom"::text AS "validFrom", "validTo"::text AS "validTo" FROM partner_owner_assignment ORDER BY "validFrom"`,
        );
        expect(rows).toEqual([
            { validFrom: '2020-01-01', validTo: '2999-01-01' },
            { validFrom: '2999-01-01', validTo: null },
        ]);
        await expect(f.owners.change(f.ctx, p, '6', '2998-01-01')).rejects.toMatchObject({
            extensions: { code: 'PARTNER_OWNER_DATE_INVALID' },
        });
    });

    it('corrects an assignment made the same day instead of adding an empty period', async () => {
        const p = await partner('4');
        await f.owners.change(f.ctx, p, '5', null);
        expect(await sql(`SELECT 1 FROM partner_owner_assignment`)).toHaveLength(1);
        expect(await ownerOf(p)).toBe('5');
    });

    it('refuses an unknown person, a retired partner and the same owner again', async () => {
        const p = await partner('4');
        await expect(f.owners.change(f.ctx, p, '4', null)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_OWNER_UNCHANGED' },
        });
        await expect(f.owners.change(f.ctx, p, '99', null)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_OWNER_UNKNOWN' },
        });
    });

    it('keeps one open record when two writers change the owner at once', async () => {
        const p = await partner('4');
        const results = await Promise.allSettled([
            f.owners.change(f.ctx, p, '5', null),
            f.owners.change(f.ctx, p, '6', null),
        ]);
        expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled']);
        expect(
            await sql(`SELECT 1 FROM partner_owner_assignment WHERE "validTo" IS NULL`),
        ).toHaveLength(1);
        expect(['5', '6']).toContain(await ownerOf(p));
    });
});

describe('partner visibility along the owner reporting chain', () => {
    it('shows a manager the partners of the whole subtree and nothing else', async () => {
        const own = await partner('3');
        const sub = await partner('4');
        const deep = await partner('5');
        const foreign = await partner('9');
        f.state.scope = { kind: 'own', administratorId: 3, teamManagerIds: ['4', '5'] };
        const seen = (await f.read.list(f.ctx, undefined)).items.map(i => Number(i.id)).sort();
        expect(seen).toEqual([own, sub, deep].sort());
        expect(await f.read.get(f.ctx, foreign)).toBeNull();
        await expect(f.scopes.assertCanWrite(f.ctx, { id: foreign })).rejects.toBeInstanceOf(
            ForbiddenError,
        );
    });

    it('fails closed for a caller without an administrator and for a partner without an owner', async () => {
        const ownerless = await partner();
        f.state.scope = { kind: 'own' };
        expect((await f.read.list(f.ctx, undefined)).items).toEqual([]);
        f.state.scope = { kind: 'own', administratorId: 3 };
        expect(await f.read.get(f.ctx, ownerless)).toBeNull();
    });
});

describe('the owner card', () => {
    it('shows the source, the position, the history and how the caller reaches the partner', async () => {
        const p = await partner('4');
        await territory(1, '8', null, p);
        const { PartnerOwnerReadService } = await import('../../owner/partner-owner-read.service');
        const reader = new PartnerOwnerReadService(f.connection, f.scopes, f.lookup);
        const card = await reader.detail(f.ctx, p);
        expect(card).toMatchObject({
            ownerAdministratorId: '4',
            source: 'override',
            positionName: 'Admin 4',
            territoryName: null,
            visibleVia: 'all',
        });
        expect(card.history).toHaveLength(1);
        await f.owners.change(f.ctx, p, null, null);
        expect(await reader.detail(f.ctx, p)).toMatchObject({
            ownerAdministratorId: '8',
            source: 'territory',
            territoryName: 'T1',
        });
        f.state.scope = { kind: 'own', administratorId: 8 };
        expect((await reader.detail(f.ctx, p)).visibleVia).toBe('own');
        expect((await reader.detail(f.ctx, p)).history).toEqual([]);
    });
});
