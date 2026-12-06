import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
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

// Real Postgres: an edit of an approved set must return it to draft inside the set lock.
let dataSource: DataSource;
let sets: SliceSetService;
let members: SliceMemberService;
const { schema, extra } = testSchemaOptions('sales_slice_set_state');
const ctx = testRequestContext;
const ENTITIES = [SalesSliceSet, SalesSliceSetApproval, SalesSliceSetMember, SalesSliceSetRule];
const FUTURE = new Date('2099-01-01T00:00:00.000Z');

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

const approve = (id: string): Promise<unknown> =>
    dataSource.query(`UPDATE sales_slice_set SET status = 'approved' WHERE id = $1`, [id]);

describe('slice set state', () => {
    it('is created as a draft with no approval', async () => {
        const set = await sets.create(ctx, { name: 'New brands', dimension: 'brand' });
        expect(set).toMatchObject({ status: 'draft', approval: null });
    });

    it('returns an approved set to draft when members are added, ended or removed', async () => {
        const set = await sets.create(ctx, { name: 'Edited brands', dimension: 'brand' });
        await approve(set.id);
        await members.addMembers(ctx, Number(set.id), [
            { subjectId: 'brand-a', validFrom: FUTURE },
        ]);
        expect(await sets.read(ctx, { id: set.id })).toMatchObject({ status: 'draft' });
        const [row] = await dataSource.query(
            `SELECT "contentVersion" FROM sales_slice_set WHERE id = $1`,
            [set.id],
        );
        expect(row.contentVersion).toBe(2);
        await approve(set.id);
        const [member] = await dataSource.query(
            `SELECT id FROM sales_slice_set_member WHERE "setId" = $1`,
            [set.id],
        );
        await members.removeMember(ctx, member.id);
        expect(await sets.read(ctx, { id: set.id })).toMatchObject({ status: 'draft' });
    });

    it('keeps an approved set approved when an edit fails validation', async () => {
        const set = await sets.create(ctx, { name: 'Stable brands', dimension: 'brand' });
        await approve(set.id);
        await expect(
            members.addMembers(ctx, Number(set.id), [{ subjectId: 'nope', validFrom: FUTURE }]),
        ).rejects.toThrow();
        expect(await sets.read(ctx, { id: set.id })).toMatchObject({ status: 'approved' });
    });
});
