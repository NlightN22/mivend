import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntityNotFoundError } from '@vendure/core';
import { ChangeJournalService } from '@mivend/plugin-change-journal';
import { createTestConnection, dropTestSchema } from 'shared';

import { TerritoryJournalService } from '../../territory-journal.service';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: one journal over the territory, its members and its assignees, inside the territory scope.
let f: Fixture;
let journal: TerritoryJournalService;
let own: number;
let foreign: number;

const entry = (entityType: string, entityId: number | string, changes: object): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO "change_journal_entry" ("uuid", "occurredAt", "actorType", "source", "entityType", "entityId", "action", "changes")
         VALUES (gen_random_uuid(), now(), 'administrator', 'admin-api:test', $1, $2, 'update', $3)`,
        [entityType, String(entityId), JSON.stringify(changes)],
    );

beforeAll(async () => {
    f = await createFixture('territories_journal');
    const connection = createTestConnection(f.dataSource);
    journal = new TerritoryJournalService(connection, f.read, new ChangeJournalService(connection));
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "change_journal_entry"');
    await f.dataSource.query(`INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'D1')`);
    f.state.departments = new Map([
        ['1', 'dept-1'],
        ['2', 'dept-1'],
        ['3', 'dept-1'],
    ]);
    own = Number((await f.territory('own', 'dept-1', 'b2b')).id);
    foreign = Number((await f.territory('foreign', 'dept-1', 'b2c')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory journal', () => {
    it('gathers the territory, its members and its assignees and nothing of another territory', async () => {
        const c = await f.counterparty(true);
        await f.members.add(f.ctx, own, [Number(c.id)], '2020-01-01');
        await f.write.setAssignee(f.ctx, own, '3', '2020-01-01');
        const memberId = (
            await f.dataSource.query(
                `SELECT "id" FROM "partner_territory_member" WHERE "territoryId" = $1`,
                [own],
            )
        )[0].id;
        const assigneeId = (
            await f.dataSource.query(
                `SELECT "id" FROM "territory_assignee" WHERE "territoryId" = $1`,
                [own],
            )
        )[0].id;
        await entry('Territory', own, { name: { before: 'a', after: 'b' } });
        await entry('PartnerTerritoryMember', memberId, {
            validTo: { before: null, after: '2030-01-01' },
        });
        await entry('TerritoryAssignee', assigneeId, {
            administratorId: { before: '2', after: '3' },
        });
        await entry('Territory', foreign, { name: { before: 'x', after: 'y' } });
        await entry('PartnerTerritoryMember', 999999, {
            validTo: { before: null, after: '2030-01-01' },
        });

        const page = await journal.entries(f.ctx, own, { take: 10 }, null);
        expect(page.totalItems).toBe(3);
        expect(page.items.map(i => i.entityType).sort()).toEqual([
            'PartnerTerritoryMember',
            'Territory',
            'TerritoryAssignee',
        ]);
    });

    it('includes the transfer requests where the territory is the source or the target', async () => {
        const target = Number((await f.territory('target', 'dept-1', 'b2b', '2')).id);
        const c = await f.counterparty(true);
        await f.members.add(f.ctx, own, [Number(c.id)], '2020-01-01');
        const created = await f.transfers.create(f.ctx, {
            fromTerritoryId: String(own),
            toTerritoryId: String(target),
            counterpartyIds: [String(c.id)],
            reason: 'Rebalance',
            effectiveDate: '2099-01-01',
        });
        await entry('TerritoryTransferRequest', created.id, {
            status: { before: 'draft', after: 'submitted' },
        });
        await entry('TerritoryTransferRequest', 999999, { status: { before: 'a', after: 'b' } });
        for (const territoryId of [own, target]) {
            const page = await journal.entries(f.ctx, territoryId, { take: 10 }, null);
            expect(page.items.map(i => i.entityType)).toContain('TerritoryTransferRequest');
        }
        expect((await journal.entries(f.ctx, foreign, { take: 10 }, null)).totalItems).toBe(0);
    });

    it('pages and searches the gathered entries', async () => {
        for (let i = 0; i < 5; i++) await entry('Territory', own, { name: { after: `n${i}` } });
        await entry('Territory', own, { name: { after: 'needle' } });
        expect((await journal.entries(f.ctx, own, { take: 2, skip: 4 }, null)).items).toHaveLength(
            2,
        );
        const found = await journal.entries(f.ctx, own, { take: 10 }, { search: 'needle' });
        expect(found.totalItems).toBe(1);
    });

    it('answers as missing for a territory out of the caller scope', async () => {
        await f.write.setAssignee(f.ctx, own, '3', '2020-01-01');
        f.state.scope = { kind: 'own', administratorId: '3' };
        await expect(journal.entries(f.ctx, foreign, { take: 10 }, null)).rejects.toBeInstanceOf(
            EntityNotFoundError,
        );
        await expect(journal.entries(f.ctx, own, { take: 10 }, null)).resolves.toBeDefined();
    });
});
