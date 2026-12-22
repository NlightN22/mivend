import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntityNotFoundError, ForbiddenError, type RequestContext } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { Counterparty, CounterpartyService } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { Partner } from '../../entities/partner.entity';
import { PartnerScopeService } from '../../partner-scope.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres and the real access checks: a head of another branch creates from a subordinate's client (#467).
const HEAD = { id: 1, branchId: 'branch-head' };
const SUBORDINATE = '7';
const STRANGER = '8';
let f: PartnerFixture;
let originals: { access: object; find: CounterpartyService['findOneVisible'] };
let real: AccessScopeService;

beforeAll(async () => {
    f = await createPartnerFixture('partner_create_team');
    real = new AccessScopeService(
        {
            findOneByUserId: async () => ({
                id: HEAD.id,
                user: { roles: [{ code: 'department-head' }] },
                customFields: { branchId: HEAD.branchId },
            }),
        } as never,
        { maxScopeFor: async () => 'department' } as never,
        { activeManagerIds: async () => [] } as never,
        { team: async () => ({ administratorIds: [String(HEAD.id), SUBORDINATE] }) } as never,
    );
    const service = Object.assign(Object.create(CounterpartyService.prototype), {
        connection: f.connection,
        accessScopeService: real,
    }) as CounterpartyService;
    originals = {
        access: { ...(f.accessScope as object) },
        find: f.counterpartyService.findOneVisible,
    };
    Object.assign(f.accessScope as object, {
        resolveCounterpartyScope: real.resolveCounterpartyScope.bind(real),
        assertCounterpartyWritable: real.assertCounterpartyWritable.bind(real),
    });
    f.counterpartyService.findOneVisible = service.findOneVisible.bind(service);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    Object.assign(f.accessScope as object, originals.access);
    f.counterpartyService.findOneVisible = originals.find;
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function client(name: string, assignedManagerId: string): Promise<number> {
    const id = await f.counterparty(name);
    await f.dataSource
        .getRepository(Counterparty)
        .update(id, { assignedManagerId, branchId: 'branch-client' });
    return id;
}
// A mutation without a readable GraphQL document, so the team is never added implicitly.
const mutation = (): RequestContext => ({ ...f.ctx, activeUserId: 1 }) as RequestContext;
const create = (counterpartyId: number, siteIds: string[] = []): Promise<Partner> =>
    f.write.createManual(mutation(), {
        counterpartyId: String(counterpartyId),
        responsibleAdministratorId: SUBORDINATE,
        siteIds,
    });

describe('partner creation by a head of another branch', () => {
    it("creates from a subordinate's clients and leaves the customer untouched", async () => {
        const own = await client('Team client', SUBORDINATE);
        const site = await f.site(await client('Team other', SUBORDINATE));
        const before = await f.dataSource
            .getRepository(Counterparty)
            .find({ order: { id: 'ASC' } });
        await create(own, [String(site.id)]);
        expect(await f.dataSource.getRepository(Partner).count()).toBe(1);
        expect(
            await f.dataSource.getRepository(Counterparty).find({ order: { id: 'ASC' } }),
        ).toEqual(before);
    });

    it('refuses a client outside the team, as counterparty and as site owner', async () => {
        const own = await client('Team client', SUBORDINATE);
        const foreign = await client('Foreign', STRANGER);
        await expect(create(foreign)).rejects.toBeInstanceOf(EntityNotFoundError);
        const site = await f.site(foreign);
        await expect(create(own, [String(site.id)])).rejects.toBeInstanceOf(EntityNotFoundError);
        expect(await f.dataSource.getRepository(Partner).count()).toBe(0);
    });

    it("keeps the customer unwritable for the head, subordinate's client included", async () => {
        const id = await client('Team client', SUBORDINATE);
        const row = await f.dataSource.getRepository(Counterparty).findOneByOrFail({ id });
        await expect(real.assertCounterpartyWritable(mutation(), row)).rejects.toBeInstanceOf(
            ForbiddenError,
        );
    });

    it('returns the partner it created even when the read scope does not show its owner', async () => {
        const id = await client('Team client', SUBORDINATE);
        const created = await create(id);
        const narrow = { kind: 'own', administratorId: HEAD.id };
        const resolve = f.accessScope as { resolvePartnerScope: unknown };
        const kept = resolve.resolvePartnerScope;
        resolve.resolvePartnerScope = async (_ctx: unknown, forWrite: boolean) =>
            forWrite ? { kind: 'all' } : narrow;
        try {
            await expect(f.read.get(mutation(), Number(created.id))).resolves.toBeNull();
            await expect(f.read.getCreated(mutation(), Number(created.id))).resolves.toMatchObject({
                id: Number(created.id),
            });
        } finally {
            resolve.resolvePartnerScope = kept;
        }
    });

    it('reads a subordinate owner from another department inside a mutation, as in a query', async () => {
        const id = await client('Team client', SUBORDINATE);
        await create(id);
        const own = new PartnerScopeService(
            real,
            { findOneByUserId: async () => ({ id: HEAD.id }) } as never,
            { team: async () => ({ administratorIds: [String(HEAD.id), SUBORDINATE] }) } as never,
            {} as never,
        );
        const scope = await own.resolve(mutation());
        expect(scope.administratorIds).toContain(SUBORDINATE);
    });
});
