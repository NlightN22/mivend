import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { UserInputError } from '@vendure/core';
import {
    CustomerBaseAnalyticsService,
    CustomerBaseClient,
    startEchoOrderMetricsServer,
} from '@mivend/plugin-analytics';
import type { EchoOrderMetricsServer } from '@mivend/plugin-analytics';
import { CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import { createTestConnection, dropTestSchema } from 'shared';

import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { FadingBaseService } from '../../fading/fading-base.service';
import { FadingDetailsService } from '../../fading/fading-details.service';
import { FadingService } from '../../fading/fading.service';
import { TerritoryScopeService } from '../../territory-scope.service';
import { createFixture, type Fixture } from './fixture';

// Real Postgres for the scope and filters; the analytics service is the gRPC double that records what it was asked.
let f: Fixture;
let server: EchoOrderMetricsServer;
let dir: string;
let service: FadingService;
const ids: Record<string, string> = {};

const sent = (): string[] =>
    (server.unitListRequests.at(-1) as { criteria: { counterpartyIds: string[] } }).criteria
        .counterpartyIds;
const erp = (...names: string[]): string[] => names.map(n => ids[n]).sort();

async function member(
    name: string,
    territoryId: number,
    over: Partial<TerritoryMember> = {},
): Promise<void> {
    const cp = await f.counterparty(true);
    ids[name] = cp.erpId;
    ids[`${name}#id`] = String(cp.id);
    const territory = await f.read.getUnscoped(f.ctx, territoryId);
    await f.dataSource.getRepository(TerritoryMember).save(
        new TerritoryMember({
            territoryId,
            counterpartyId: Number(cp.id),
            channelId: Number(territory?.channelId),
            kind: 'primary',
            validFrom: '2020-01-01',
            validTo: null,
            ...over,
        }),
    );
}

const assign = (territoryId: number, administratorId: string): Promise<TerritoryAssignee> =>
    f.dataSource
        .getRepository(TerritoryAssignee)
        .save(new TerritoryAssignee({ territoryId, administratorId, validFrom: '2020-01-01' }));

beforeAll(async () => {
    f = await createFixture('territories_fading', { mirror: true });
    server = await startEchoOrderMetricsServer('test-key');
    dir = await mkdtemp(join(tmpdir(), 'fading-key-'));
    await writeFile(join(dir, 'key'), 'test-key');
    const connection = createTestConnection(f.dataSource);
    const scopes = new TerritoryScopeService(
        connection,
        { resolveTerritoryScope: async () => f.state.scope } as never,
        { findOneByUserId: async () => null } as never,
        {
            team: async (_c: RequestContext, id: string) => ({
                administratorIds: f.state.teams.get(id) ?? [id],
                erpIds: [],
            }),
        } as never,
    );
    const hierarchy = {
        team: async (_c: RequestContext, id: string) => ({
            administratorIds: f.state.teams.get(id) ?? [id],
            erpIds: [],
        }),
    } as never;
    const counterparties = {
        visibleErpIdsSql: async () =>
            f.state.visible
                ? {
                      sql: `SELECT v."erpId" FROM "counterparty" v WHERE v."id" = ANY(:visibleIds)`,
                      params: { visibleIds: f.state.visible },
                  }
                : null,
    } as never;
    const base = new FadingBaseService(connection, scopes, counterparties, hierarchy);
    const directory = {
        names: async (_c: unknown, list: string[]) => new Map(list.map(x => [x, `Person ${x}`])),
    } as never;
    service = new FadingService(
        base,
        new FadingDetailsService(base, directory),
        new CustomerBaseAnalyticsService(
            new CustomerBaseClient({
                orderMetricsAddress: server.address,
                orderMetricsKeyFile: join(dir, 'key'),
                orderMetricsInsecure: true,
            }),
        ),
    );
});

afterAll(async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

beforeEach(async () => {
    await f.reset();
    server.unitListRequests.length = 0;
    const own = Number((await f.territory('own', 'dept-1', 'b2b', '8')).id);
    const team = Number((await f.territory('team', 'dept-1', 'b2c', '8')).id);
    const foreign = Number((await f.territory('foreign', 'dept-1', 'b2x', '8')).id);
    const product = Number((await f.territory('product', 'dept-1', 'b2p', '8', 'product')).id);
    await assign(own, '3');
    await assign(team, '4');
    await assign(foreign, '9');
    await assign(product, '3');
    await member('own1', own);
    await member('own2', own);
    await member('team1', team);
    await member('foreign1', foreign);
    await member('closed', own, { validTo: '2021-01-01' });
    await member('byProduct', product, { kind: 'product' });
    await member('hidden', own);
});

const list = (options = {}): ReturnType<FadingService['list']> => service.list(f.ctx, options);

describe('fading customers scope', () => {
    it('a manager gets only the open primary members of the territory served now', async () => {
        f.state.scope = { kind: 'own', administratorId: '3' };
        const result = await list();
        expect(sent()).toEqual(erp('own1', 'own2', 'hidden'));
        expect(result.scopeCustomers).toBe(3);
        const row = result.items.find(i => i.counterpartyId === ids['own1#id']);
        expect(row).toMatchObject({
            territoryNames: ['own'],
            responsibleNames: ['Person 3'],
            counterpartyId: ids['own1#id'],
        });
    });

    it('a head gets the own team through the reporting hierarchy, never a foreign territory', async () => {
        f.state.scope = { kind: 'department', administratorId: '2' };
        f.state.teams.set('2', ['2', '3', '4']);
        await list();
        expect(sent()).toEqual(erp('own1', 'own2', 'hidden', 'team1'));
        f.state.teams.set('2', ['2']);
        const none = await list();
        expect(none.items).toEqual([]);
        expect(none.scopeCustomers).toBe(0);
    });

    it('a customer the counterparty scope hides is never sent, whatever the territory', async () => {
        f.state.scope = { kind: 'own', administratorId: '3' };
        f.state.visible = [Number(ids['own1#id']), Number(ids['own2#id'])];
        await list();
        expect(sent()).toEqual(erp('own1', 'own2'));
    });

    it('a caller who sees nothing makes no analytics call at all', async () => {
        f.state.scope = { kind: 'own', administratorId: '77' };
        const result = await list();
        expect(result).toMatchObject({ outcome: 'OK', items: [], totalItems: 0 });
        expect(server.unitListRequests).toEqual([]);
    });

    it('the whole company scope still leaves out closed and product members', async () => {
        f.state.scope = { kind: 'all', administratorId: '1' };
        await list();
        expect(sent()).toEqual(erp('own1', 'own2', 'hidden', 'team1', 'foreign1'));
    });
});

describe('fading customers filters', () => {
    beforeEach(() => {
        f.state.scope = { kind: 'all', administratorId: '1' };
    });

    it('cut the id set before the call: territory name, responsible with the team, states', async () => {
        await list({ filter: { territoryName: { contains: 'TEA' } } });
        expect(sent()).toEqual(erp('team1'));
        f.state.teams.set('2', ['2', '3']);
        await list({ filter: { assigneeId: { eq: '2' } } });
        expect(sent()).toEqual(erp('own1', 'own2', 'hidden'));
        await list({ states: ['LOST', 'FADING'] });
        expect(server.unitListRequests.at(-1)).toMatchObject({
            states: ['UNIT_STATE_LOST', 'UNIT_STATE_FADING'],
        });
        await list({ filter: { assigneeId: { notIn: ['9'] } } });
        expect(sent()).not.toContain(ids.foreign1);
    });

    it('a customer group means the group and every subgroup', async () => {
        const groups = f.dataSource.getRepository(CounterpartyGroupErp);
        const group = (erpId: string, parentId: string | null): Promise<unknown> =>
            groups.save(
                Object.assign(new CounterpartyGroupErp(), { erpId, name: erpId, parentId }),
            );
        await group('grp-1', null);
        await group('grp-2', 'grp-1');
        await group('grp-3', null);
        await f.dataSource.query(
            `UPDATE "counterparty" SET "erpGroupLabel" = 'grp-2' WHERE "erpId" = $1`,
            [ids.own2],
        );
        await f.dataSource.query(
            `UPDATE "counterparty" SET "erpGroupLabel" = 'grp-3' WHERE "erpId" = $1`,
            [ids.team1],
        );
        await list({ filter: { shortName: { inGroup: ['grp-1'] } } });
        expect(sent()).toEqual(erp('own1', 'own2', 'hidden', 'foreign1'));
        await list({ filter: { shortName: { notInGroup: ['grp-1'] } } });
        expect(sent()).toEqual(erp('team1'));
    });

    it('a name search narrows the set and hostile text is only a bound value', async () => {
        await list({ search: ids.own1 });
        expect(sent()).toEqual(erp('own1'));
        const result = await list({ search: `'; DROP TABLE territory; --` });
        expect(result.items).toEqual([]);
        expect((await f.read.list(f.ctx, undefined)).totalItems).toBeGreaterThan(0);
    });

    it('an unknown field or operator is an input error, not an unfiltered answer', async () => {
        await expect(list({ filter: { counterpartyId: { eq: '1' } } })).rejects.toThrow(
            UserInputError,
        );
        await expect(list({ filter: { assigneeId: { contains: '1' } } })).rejects.toThrow(
            UserInputError,
        );
    });
});

describe('fading customers paging', () => {
    it('the page is the service page: skip and take pick rows, the total comes from the counts', async () => {
        f.state.scope = { kind: 'all', administratorId: '1' };
        const page = await list({ take: 2, skip: 1 });
        expect(page.items).toHaveLength(2);
        expect(page.totalItems).toBe(5);
        expect(page.stateCounts.reduce((sum, c) => sum + c.customers, 0)).toBe(5);
        const taken = server.unitListRequests.map(r => (r as { pageToken: string }).pageToken);
        expect(taken).toEqual(['']);
    });
});
