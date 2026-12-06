import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, EntityNotFoundError, UserInputError } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetApproval } from '../../entities/sales-slice-set-approval.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { SliceMemberService } from '../../slice-member.service';
import { SliceSetService } from '../../slice-set.service';
import { SliceSubjectSourcesService } from '../../slice-subject-sources.service';

let dataSource: DataSource;
let sets: SliceSetService;
let members: SliceMemberService;

const { schema, extra } = testSchemaOptions('sales_slice_set_read');
const ctx = testRequestContext;
const ENTITIES = [SalesSliceSet, SalesSliceSetApproval, SalesSliceSetMember, SalesSliceSetRule];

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
    await dataSource.query(
        `CREATE TABLE manufacturer ("externalId" varchar, name varchar, "isActive" boolean)`,
    );
    await dataSource.query(`INSERT INTO manufacturer VALUES ('brand-a', 'Alpha', true)`);
    const connection = createTestConnection(dataSource);
    sets = new SliceSetService(connection);
    members = new SliceMemberService(connection, new SliceSubjectSourcesService(connection));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('single slice set read', () => {
    it('reads by code or by id with the active member count', async () => {
        const created = await sets.create(ctx, { name: 'Key brands', dimension: 'brand' });
        await members.addMembers(ctx, Number(created.id), [
            { subjectId: 'brand-a', validFrom: new Date('2020-01-01T00:00:00.000Z') },
        ]);
        const expected = { id: created.id, code: created.code, activeMemberCount: 1 };
        expect(await sets.read(ctx, { code: created.code })).toMatchObject(expected);
        expect(await sets.read(ctx, { id: created.id })).toMatchObject(expected);
    });

    it('is not-found for an unknown key and refuses none or both arguments', async () => {
        const created = await sets.create(ctx, { name: 'Other brands', dimension: 'brand' });
        for (const key of [{ code: created.code.slice(0, -1) }, { id: 999 }, { id: 'abc' }]) {
            await expect(sets.read(ctx, key)).rejects.toThrow(EntityNotFoundError);
        }
        for (const key of [{}, { id: created.id, code: created.code }]) {
            await expect(sets.read(ctx, key)).rejects.toThrow(UserInputError);
        }
    });
});
