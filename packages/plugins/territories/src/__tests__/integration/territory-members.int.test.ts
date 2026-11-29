import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, ForbiddenError } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { Territory } from '../../entities/territory.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { canWriteTerritory } from '../../scope-rules';
import { TerritoryMemberService } from '../../territory-member.service';
import type { TerritoryScope } from '../../types';

// Real Postgres: the unique indexes, the channel lock and the close rule are decided in SQL.
const { schema, extra } = testSchemaOptions('territories');
const ctx = testRequestContext;
const ENTITIES = [Territory, TerritoryMember, TerritoryAssignee, Counterparty, Department];

let dataSource: DataSource;
let members: TerritoryMemberService;
let scope: TerritoryScope;
let b2bA: Territory;
let b2bB: Territory;
let b2c: Territory;
let sequence = 0;

const newCounterparty = (isActive: boolean): Promise<Counterparty> => {
    sequence += 1;
    return dataSource.getRepository(Counterparty).save(
        new Counterparty({
            erpId: `cp-${sequence}`,
            legalName: `Legal ${sequence}`,
            shortName: `Short ${sequence}`,
            isActive,
        } as never),
    );
};
const newTerritory = (code: string, departmentErpId: string, channel: string): Promise<Territory> =>
    dataSource
        .getRepository(Territory)
        .save(new Territory({ code, name: code, departmentErpId, channel }));
const currentOf = (counterpartyId: number, channel: string): Promise<TerritoryMember[]> =>
    dataSource.getRepository(TerritoryMember).findBy({ counterpartyId, channel });

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    const scopes = {
        loadWritable: async (_ctx: unknown, id: number): Promise<Territory> => {
            const row = await dataSource.getRepository(Territory).findOneByOrFail({ id });
            if (!canWriteTerritory(scope, row)) throw new ForbiddenError();
            return row;
        },
    } as never;
    members = new TerritoryMemberService(connection, scopes);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE "territory_member", "territory_assignee", "territory", "counterparty" RESTART IDENTITY CASCADE',
    );
    scope = { kind: 'all', administratorId: '1', departmentErpIds: null };
    b2bA = await newTerritory('a', 'dept-1', 'b2b');
    b2bB = await newTerritory('b', 'dept-1', 'b2b');
    b2c = await newTerritory('c', 'dept-1', 'b2c');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('territory members', () => {
    it('adds a counterparty once per channel and allows another channel', async () => {
        const cp = await newCounterparty(true);
        await members.add(ctx, Number(b2bA.id), [Number(cp.id)], '2026-01-01');
        await expect(
            members.add(ctx, Number(b2bB.id), [Number(cp.id)], '2026-01-01'),
        ).rejects.toThrow(/already in a territory/);
        await members.add(ctx, Number(b2c.id), [Number(cp.id)], '2026-01-01');
        expect(await currentOf(Number(cp.id), 'b2b')).toHaveLength(1);
    });

    it('moves a counterparty: close then open from the same date, no gap and no overlap', async () => {
        const cp = await newCounterparty(false);
        const id = Number(cp.id);
        await members.add(ctx, Number(b2bA.id), [id], '2026-01-01');
        await members.close(ctx, Number(b2bA.id), [id], '2026-03-01');
        await members.add(ctx, Number(b2bB.id), [id], '2026-03-01');
        await expect(members.add(ctx, Number(b2bA.id), [id], '2026-02-01')).rejects.toThrow();
        const rows = await currentOf(id, 'b2b');
        expect(rows.map(r => [r.territoryId, r.validFrom, r.validTo])).toEqual(
            expect.arrayContaining([
                [Number(b2bA.id), '2026-01-01', '2026-03-01'],
                [Number(b2bB.id), '2026-03-01', null],
            ]),
        );
    });

    it('refuses to close an active counterparty and one that is not a current member', async () => {
        const active = await newCounterparty(true);
        const inactive = await newCounterparty(false);
        await members.add(
            ctx,
            Number(b2bA.id),
            [Number(active.id), Number(inactive.id)],
            '2026-01-01',
        );
        await expect(
            members.close(ctx, Number(b2bA.id), [Number(active.id)], '2026-02-01'),
        ).rejects.toThrow(/only be moved/);
        await expect(
            members.close(ctx, Number(b2bB.id), [Number(inactive.id)], '2026-02-01'),
        ).rejects.toThrow(/Not current members/);
        await members.close(ctx, Number(b2bA.id), [Number(inactive.id)], '2026-02-01');
        expect((await currentOf(Number(inactive.id), 'b2b'))[0].validTo).toBe('2026-02-01');
    });

    it('one concurrent writer wins when two territories add the same counterparty', async () => {
        const cp = await newCounterparty(true);
        const id = Number(cp.id);
        const results = await Promise.allSettled([
            members.add(ctx, Number(b2bA.id), [id], '2026-01-01'),
            members.add(ctx, Number(b2bB.id), [id], '2026-01-01'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const failure = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
        expect(String(failure.reason)).toMatch(/already in a territory/);
        expect(await currentOf(id, 'b2b')).toHaveLength(1);
    });

    it('a head of another department cannot change the territory', async () => {
        scope = { kind: 'department', administratorId: '2', departmentErpIds: ['dept-9'] };
        const cp = await newCounterparty(true);
        await expect(
            members.add(ctx, Number(b2bA.id), [Number(cp.id)], '2026-01-01'),
        ).rejects.toThrow(ForbiddenError);
        scope = { kind: 'own', administratorId: '3', departmentErpIds: null };
        await expect(
            members.add(ctx, Number(b2bA.id), [Number(cp.id)], '2026-01-01'),
        ).rejects.toThrow(ForbiddenError);
    });
});

describe('database invariants', () => {
    it('allows one open member per counterparty and channel and one open assignee per territory', async () => {
        const cp = await newCounterparty(true);
        const repo = dataSource.getRepository(TerritoryMember);
        const row = (territoryId: number): TerritoryMember =>
            new TerritoryMember({
                territoryId,
                counterpartyId: Number(cp.id),
                channel: 'b2b',
                validFrom: '2026-01-01',
                validTo: null,
            });
        await repo.save(row(Number(b2bA.id)));
        await expect(repo.save(row(Number(b2bB.id)))).rejects.toThrow(/IDX_territory_member_open/);
        const assignees = dataSource.getRepository(TerritoryAssignee);
        const person = (administratorId: string, validFrom: string): TerritoryAssignee =>
            new TerritoryAssignee({
                territoryId: Number(b2bA.id),
                administratorId,
                validFrom,
                validTo: null,
            });
        await assignees.save(person('7', '2026-01-01'));
        await expect(assignees.save(person('8', '2026-02-01'))).rejects.toThrow(
            /IDX_territory_assignee_open/,
        );
    });
});
