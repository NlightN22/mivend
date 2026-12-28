import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ReportingHierarchyService } from '../../../hierarchy/reporting-hierarchy.service';

@Entity('administrator')
class TestAdministrator {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
    @Column({ name: 'customFieldsErpid', type: 'varchar', length: 255, nullable: true })
    erpId!: string | null;
}

@Entity('employee_manager')
class TestEmployeeManager {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', array: true, default: '{}' }) managerErpIds!: string[];
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', default: false }) isDeleted!: boolean;
}

const { schema, extra } = testSchemaOptions('access_reporting_hierarchy');
let dataSource: DataSource;
let service: ReportingHierarchyService;
const request = (): RequestContext => ({}) as RequestContext;

const ids: Record<string, string> = {};

async function person(erpId: string | null, managers: string[], flags = {}): Promise<void> {
    const admin = await dataSource
        .getRepository(TestAdministrator)
        .save({ erpId, deletedAt: null });
    ids[erpId ?? 'none'] = String(admin.id);
    if (erpId) {
        await dataSource
            .getRepository(TestEmployeeManager)
            .save({ erpId, managerErpIds: managers, ...flags });
    }
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestAdministrator, TestEmployeeManager],
        synchronize: true,
    });
    await dataSource.initialize();
    service = new ReportingHierarchyService({
        rawConnection: dataSource,
        getRepository: () => dataSource.getRepository(TestAdministrator),
    } as unknown as TransactionalConnection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE "administrator", "employee_manager" RESTART IDENTITY');
});

describe('ReportingHierarchyService', () => {
    it('a head sees the subordinates at any depth, not a peer head and not the head above', async () => {
        await person('top', []);
        await person('head-a', ['top']);
        await person('head-b', ['top']);
        await person('lead', ['head-a']);
        await person('mgr-1', ['lead']);
        await person('mgr-2', ['head-a']);
        await person('other', ['head-b']);
        const team = await service.team(request(), ids['head-a']).then(t => t.administratorIds);
        expect(team.sort()).toEqual([ids['head-a'], ids.lead, ids['mgr-1'], ids['mgr-2']].sort());
    });

    it('leaves out inactive and deleted people, keeps those below them, and survives a cycle', async () => {
        await person('head', ['sub-b']);
        await person('sub-a', ['head']);
        await person('sub-b', ['sub-a']);
        await person('gone', ['head'], { isDeleted: true });
        await person('idle', ['head'], { isActive: false });
        await person('under-gone', ['gone']);
        const team = await service.team(request(), ids.head).then(t => t.administratorIds);
        expect(team.sort()).toEqual(
            [ids.head, ids['sub-a'], ids['sub-b'], ids['under-gone']].sort(),
        );
    });

    it('lists the ERP ids of the team too, including a subordinate who has no administrator', async () => {
        await person('head', []);
        await dataSource
            .getRepository(TestEmployeeManager)
            .save({ erpId: 'unlinked', managerErpIds: ['head'] });
        const team = await service.team(request(), ids.head);
        expect(team.erpIds.sort()).toEqual(['head', 'unlinked']);
        expect(team.administratorIds).toEqual([ids.head]);
    });

    it('a person without an ERP id or without a hierarchy row is only themselves', async () => {
        await person(null, []);
        expect((await service.team(request(), ids.none)).administratorIds).toEqual([ids.none]);
    });
});
