import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestConnection, dropTestSchema } from 'shared';

import { TerritoryUnassignedFeedService } from '../../territory-unassigned-feed.service';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: who receives the unassigned-partner task, over the reporting rows.
let f: Fixture;
let feed: TerritoryUnassignedFeedService;
let partnerId: number;

beforeAll(async () => {
    f = await createFixture('territories_unassigned_head', { mirror: false });
    feed = new TerritoryUnassignedFeedService(createTestConnection(f.dataSource));
});

beforeEach(async () => {
    await f.reset();
    await f.watch('grp-1', 'b2b');
    const counterparty = Number((await f.counterparty(true, 'dept-1')).id);
    partnerId = Number((await f.partners.partner('p1')).id);
    await f.partners.link(partnerId, counterparty);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function ownedBy(erpId: string): Promise<void> {
    await f.dataSource.query(
        `INSERT INTO "administrator" ("id", "customFieldsErpid") VALUES (7, $1)`,
        [erpId],
    );
    await f.dataSource.query(
        `INSERT INTO "staff_position" ("uuid", "name", "administratorId") VALUES (gen_random_uuid(), '7', 7)`,
    );
    await f.dataSource.query(
        `INSERT INTO "partner_owner_assignment" ("uuid", "partnerId", "positionId", "validFrom")
         SELECT gen_random_uuid(), $1, "id", CURRENT_DATE FROM "staff_position"`,
        [partnerId],
    );
}
async function rows(list: Array<[string, string[], boolean?]>): Promise<void> {
    for (const [erpId, heads, active = true] of list) {
        await f.dataSource.query(
            `INSERT INTO "employee_manager" ("erpId", "managerErpIds", "isActive") VALUES ($1, $2, $3)`,
            [erpId, heads, active],
        );
    }
}
const root = async (erpId: string): Promise<void> => {
    await f.dataSource.query(
        `INSERT INTO "employee_manager" ("erpId", "absenceReason")
         VALUES ($1, 'EMPLOYEE_MANAGER_ABSENCE_REASON_ROOT_ROW')`,
        [erpId],
    );
};
const assignee = async (): Promise<string | undefined> =>
    (await feed.recipientsWithUnassigned(f.ctx)).find(r => r.kind === 'assignee')?.id;

describe('recipient of the unassigned feed', () => {
    it('is the first head of the owner, whatever the depth above', async () => {
        await ownedBy('own');
        await rows([
            ['own', ['head-b', 'head-a']],
            ['head-b', ['boss']],
        ]);
        expect(await assignee()).toBe('head-b');
    });

    it('is the owner without a head, and the single top without an owner', async () => {
        await root('top');
        expect(await assignee()).toBe('top');
        await ownedBy('own');
        expect(await assignee()).toBe('own');
    });

    it('falls to the department with no owner and two tops', async () => {
        await root('top-a');
        await root('top-b');
        expect(await feed.recipientsWithUnassigned(f.ctx)).toEqual([
            { kind: 'department', id: 'dept-1' },
        ]);
    });

    it('skips inactive heads to the next active one above', async () => {
        await ownedBy('own');
        await rows([
            ['own', ['gone', 'peer']],
            ['gone', ['gone-too'], false],
            ['gone-too', ['boss'], false],
        ]);
        expect(await assignee()).toBe('peer');
        await f.dataSource.query(
            `UPDATE "employee_manager" SET "managerErpIds" = '{gone}' WHERE "erpId" = 'own'`,
        );
        expect(await assignee()).toBe('boss');
    });

    it('takes the head of an inactive owner, and the owner when nobody active is above', async () => {
        await ownedBy('own');
        await rows([['own', ['boss'], false]]);
        expect(await assignee()).toBe('boss');
        await rows([['boss', ['own'], false]]);
        expect(await assignee()).toBe('own');
    });
});
