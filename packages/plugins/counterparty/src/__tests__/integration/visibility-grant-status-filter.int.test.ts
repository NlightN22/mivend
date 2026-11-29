import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, DeleteDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Administrator, type RequestContext, type TransactionalConnection } from '@vendure/core';
import { VisibilityGrant } from '@mivend/plugin-access-control';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { VisibilityGrantQueryService } from '../../visibility/visibility-grant-query.service';

@Entity('administrator')
class TestAdmin {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'A' }) firstName!: string;
    @Column({ type: 'varchar', default: 'B' }) lastName!: string;
    @DeleteDateColumn({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
}

@Entity('visibility_grant')
class TestGrant {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
    @Column({ type: 'varchar' }) granteeAdministratorId!: string;
    @Column({ type: 'varchar', default: 'manager' }) subjectKind!: string;
    @Column({ type: 'varchar' }) subjectRef!: string;
    @Column({ type: 'timestamp', nullable: true }) validFrom!: Date | null;
    @Column({ type: 'timestamp', nullable: true }) validTo!: Date | null;
    @Column({ type: 'text', default: 'test' }) reason!: string;
    @Column({ type: 'varchar', nullable: true }) grantedByAdministratorId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) revokedAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) revokedByAdministratorId!: string | null;
}

const { schema, extra } = testSchemaOptions('visibility_grant_status');
const DAY = 86_400_000;
let dataSource: DataSource;
let service: VisibilityGrantQueryService;
const byStatus: Record<'active' | 'scheduled' | 'expired' | 'revoked', string> = {
    active: '',
    scheduled: '',
    expired: '',
    revoked: '',
};
const ctx = { activeUserId: 'u', userHasPermissions: () => true } as unknown as RequestContext;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestAdmin, TestGrant],
        synchronize: true,
    });
    await dataSource.initialize();
    const base = createTestConnection(dataSource);
    const conn = {
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(
                c,
                (entity === VisibilityGrant
                    ? TestGrant
                    : entity === Administrator
                      ? TestAdmin
                      : entity) as never,
            ),
    } as unknown as TransactionalConnection;
    service = new VisibilityGrantQueryService(conn, {} as never, {} as never, {} as never);
    const repo = dataSource.getRepository(TestGrant);
    const save = async (over: Partial<TestGrant>): Promise<string> =>
        String(
            (
                await repo.save(
                    repo.create({ granteeAdministratorId: '1', subjectRef: '2', ...over }),
                )
            ).id,
        );
    byStatus.active = await save({});
    byStatus.scheduled = await save({ validFrom: new Date(Date.now() + DAY) });
    byStatus.expired = await save({ validTo: new Date(Date.now() - DAY) });
    byStatus.revoked = await save({ revokedAt: new Date() });
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

const ids = async (args: object): Promise<string[]> =>
    (await service.findPage(ctx, args)).items.map(i => i.id).sort();

describe('VisibilityGrantQueryService status lists (real Postgres)', () => {
    it('statuses is one of: matches each derived status, and a union of two', async () => {
        expect(await ids({ statuses: ['active'] })).toEqual([byStatus.active]);
        expect(await ids({ statuses: ['scheduled', 'revoked'] })).toEqual(
            [byStatus.scheduled, byStatus.revoked].sort(),
        );
    });

    it('excludeStatuses is not one of: keeps every other status', async () => {
        expect(await ids({ excludeStatuses: ['revoked', 'expired'] })).toEqual(
            [byStatus.active, byStatus.scheduled].sort(),
        );
    });

    it('combines both lists and treats an empty list as no filter', async () => {
        expect(
            await ids({ statuses: ['active', 'expired'], excludeStatuses: ['expired'] }),
        ).toEqual([byStatus.active]);
        expect(await ids({ statuses: [], excludeStatuses: [] })).toHaveLength(4);
    });

    it('rejects an unknown status with a user error, not a database error', async () => {
        await expect(ids({ statuses: ['constructor'] })).rejects.toThrow(/Unknown filter value/);
    });

    it('grantee and manager take in / notIn lists', async () => {
        const repo = dataSource.getRepository(TestGrant);
        const other = String(
            (await repo.save(repo.create({ granteeAdministratorId: '3', subjectRef: '4' }))).id,
        );
        expect(await ids({ granteeIds: ['3'] })).toEqual([other]);
        expect(await ids({ excludeGranteeIds: ['3'] })).toHaveLength(4);
        expect(await ids({ managerIds: ['4'] })).toEqual([other]);
        expect(await ids({ excludeManagerIds: ['2'] })).toEqual([other]);
    });
});
