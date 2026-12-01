import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestSchema,
    dropTestSchema,
    groupSubtreeSql,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { Counterparty } from '../../entities/counterparty.entity';
import { CounterpartyGroupErp } from '../../entities/counterparty-group-erp.entity';

// Real Postgres: a chosen group stands for itself and every subgroup, and a parent cycle cannot loop.
let dataSource: DataSource;
const { schema, extra } = testSchemaOptions('counterparty_group_subtree');
const ENTITIES = [Counterparty, CounterpartyGroupErp];

const matching = async (groups: string[]): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT c."erpId" FROM counterparty c
              WHERE c."erpGroupLabel" IN ${groupSubtreeSql('$1::text[]')} ORDER BY c."erpId"`,
            [groups],
        )
    ).map((r: { erpId: string }) => r.erpId);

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
    const groups = dataSource.getRepository(CounterpartyGroupErp);
    const group = (erpId: string, parentId: string | null): CounterpartyGroupErp =>
        Object.assign(new CounterpartyGroupErp(), { erpId, name: erpId, parentId });
    await groups.save([
        group('top', null),
        group('mid', 'top'),
        group('leaf', 'mid'),
        group('other', null),
        group('loop-a', 'loop-b'),
        group('loop-b', 'loop-a'),
    ]);
    await dataSource.getRepository(Counterparty).save(
        ['top', 'mid', 'leaf', 'other', 'loop-a', 'loop-b'].map(
            g =>
                new Counterparty({
                    erpId: `cp-${g}`,
                    legalName: g,
                    shortName: g,
                    isActive: true,
                    erpGroupLabel: g,
                } as never),
        ),
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('group subtree', () => {
    it('a group matches itself and all subgroups at any depth', async () => {
        expect(await matching(['top'])).toEqual(['cp-leaf', 'cp-mid', 'cp-top']);
        expect(await matching(['mid'])).toEqual(['cp-leaf', 'cp-mid']);
        expect(await matching(['leaf'])).toEqual(['cp-leaf']);
    });

    it('several groups, an unknown group and a parent cycle', async () => {
        expect(await matching(['leaf', 'other'])).toEqual(['cp-leaf', 'cp-other']);
        expect(await matching(['nope'])).toEqual([]);
        expect(await matching(['loop-a'])).toEqual(['cp-loop-a', 'cp-loop-b']);
    });
});
