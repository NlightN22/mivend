import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, DeleteDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Administrator } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    AccessScopeService,
    ReportingHierarchyService,
    VisibilityGrant,
    VisibilityGrantReader,
} from '@mivend/plugin-access-control';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CounterpartyService } from '../../counterparty.service';
import { Counterparty } from '../../entities/counterparty.entity';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', unique: true }) erpId!: string;
    @Column({ type: 'varchar' }) legalName!: string;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'varchar', nullable: true }) inn!: string | null;
    @Column({ type: 'bigint', default: 0 }) creditLimit!: number;
    @Column({ type: 'bigint', default: 0 }) creditBalance!: number;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'varchar', nullable: true }) assignedManagerId!: string | null;
    @Column({ type: 'varchar', nullable: true }) departmentId!: string | null;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpGroupLabel!: string | null;
}

@Entity('counterparty_team_member')
class TestTeamMember {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar' }) administratorId!: string;
    @Column({ type: 'varchar' }) role!: string;
}

@Entity('administrator')
class TestAdministrator {
    @PrimaryGeneratedColumn() id!: number;
    @DeleteDateColumn({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
    @Column({ name: 'customFieldsErpid', type: 'varchar', nullable: true }) erpId!: string | null;
}

@Entity('employee_manager')
class TestEmployeeManager {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', array: true, default: '{}' }) managerErpIds!: string[];
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', default: false }) isDeleted!: boolean;
}

@Entity('visibility_grant')
class TestGrant {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
    @Column({ type: 'timestamp', default: () => 'now()' }) updatedAt!: Date;
    @Column({ type: 'varchar' }) granteeAdministratorId!: string;
    @Column({ type: 'varchar' }) subjectKind!: string;
    @Column({ type: 'varchar' }) subjectRef!: string;
    @Column({ type: 'timestamp', nullable: true }) validFrom!: Date | null;
    @Column({ type: 'timestamp', nullable: true }) validTo!: Date | null;
    @Column({ type: 'text', default: '' }) reason!: string;
    @Column({ type: 'varchar', nullable: true }) grantedByAdministratorId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) revokedAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) revokedByAdministratorId!: string | null;
}

const { schema, extra } = testSchemaOptions('counterparty_team_visibility');
let dataSource: DataSource;
let counterparties: CounterpartyService;
let accessScope: AccessScopeService;
let scopeKind: 'own' | 'department' | 'all' = 'department';
let viewerId: number;
const adminIds: Record<string, number> = {};

const freshCtx = (): RequestContext =>
    ({
        activeUserId: 'user-1',
        userHasPermissions: () => true,
        req: { body: { query: '{ counterparties { items { id } } }' } },
    }) as unknown as RequestContext;

function mirrored(): TransactionalConnection {
    const base = createTestConnection(dataSource);
    const mirrors = new Map<unknown, unknown>([
        [Counterparty, TestCounterparty],
        [Administrator, TestAdministrator],
        [VisibilityGrant, TestGrant],
    ]);
    return {
        rawConnection: dataSource,
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(c, (mirrors.get(entity) ?? entity) as never),
    } as unknown as TransactionalConnection;
}

async function person(erpId: string, managers: string[]): Promise<void> {
    const admin = await dataSource.getRepository(TestAdministrator).save({ erpId });
    adminIds[erpId] = admin.id;
    await dataSource.getRepository(TestEmployeeManager).save({ erpId, managerErpIds: managers });
}

async function customer(
    erpId: string,
    manager: string | null,
    branchId: string | null,
): Promise<void> {
    await dataSource.getRepository(TestCounterparty).save({
        erpId,
        legalName: erpId,
        shortName: erpId,
        assignedManagerId: manager == null ? null : String(adminIds[manager]),
        branchId,
    });
}

const visible = async (): Promise<string[]> =>
    (await counterparties.findVisiblePage(freshCtx(), { take: 100 })).items
        .map(c => c.erpId)
        .sort();

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [
            TestCounterparty,
            TestTeamMember,
            TestAdministrator,
            TestEmployeeManager,
            TestGrant,
        ],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE global_settings (id serial PRIMARY KEY, "customFieldsCreditwarningpercent" int)`,
    );
    const conn = mirrored();
    accessScope = new AccessScopeService(
        {
            findOneByUserId: async () => ({
                id: viewerId,
                customFields: { branchId: 'branch-a' },
                user: { roles: [{ code: 'r' }] },
            }),
        } as never,
        { maxScopeFor: async () => scopeKind } as never,
        new VisibilityGrantReader(conn),
        new ReportingHierarchyService(conn),
    );
    counterparties = new CounterpartyService(
        conn,
        {} as never,
        {} as never,
        accessScope,
        {} as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE "counterparty", "administrator", "employee_manager", "counterparty_team_member" RESTART IDENTITY',
    );
    scopeKind = 'department';
    await person('top', []);
    await person('viewer', ['top']);
    await person('lead', ['viewer']);
    await person('deep', ['lead']);
    await person('peer', ['top']);
    viewerId = adminIds.viewer;
    await customer('cp-branch-a', 'peer', 'branch-a');
    await customer('cp-peer-b', 'peer', 'branch-b');
    await customer('cp-lead-b', 'lead', 'branch-b');
    await customer('cp-deep-c', 'deep', 'branch-c');
    await customer('cp-deep-unsorted', 'deep', null);
    await customer('cp-head-b', 'top', 'branch-b');
});

describe('a customer of the reporting team is readable across branches (#467, real Postgres)', () => {
    it('adds subordinates at any depth, not a peer or the head above', async () => {
        expect(await visible()).toEqual([
            'cp-branch-a',
            'cp-deep-c',
            'cp-deep-unsorted',
            'cp-lead-b',
        ]);
    });

    it('page total, summary, single read and visible SQL agree with the list', async () => {
        const page = await counterparties.findVisiblePage(freshCtx(), { take: 1, skip: 0 });
        expect(page.totalItems).toBe(4);
        expect((await counterparties.getSummary(freshCtx())).totalCount).toBe(4);
        const byErp = async (erpId: string): Promise<number> =>
            (await dataSource.getRepository(TestCounterparty).findOneByOrFail({ erpId })).id;
        expect(
            await counterparties.findOneVisible(freshCtx(), await byErp('cp-deep-c'), true),
        ).not.toBeNull();
        expect(
            await counterparties.findOneVisible(freshCtx(), await byErp('cp-peer-b'), true),
        ).toBeNull();
        expect(await counterparties.visibleErpIds(freshCtx(), 100, true)).toEqual([
            'cp-branch-a',
            'cp-deep-c',
            'cp-deep-unsorted',
            'cp-lead-b',
        ]);
    });

    it('a viewer without subordinates sees the branch only', async () => {
        viewerId = adminIds.deep;
        expect(await visible()).toEqual(['cp-branch-a', 'cp-deep-c', 'cp-deep-unsorted']);
    });

    // docs/access-control.md "One hierarchy core": an inactive link is skipped, its people go to the next head.
    it('an inactive link stops adding its own customers, not those below it', async () => {
        await dataSource.query(
            `UPDATE "employee_manager" SET "isActive" = false WHERE "erpId" = 'lead'`,
        );
        expect(await visible()).toEqual(['cp-branch-a', 'cp-deep-c', 'cp-deep-unsorted']);
    });

    it('a switched-off last subordinate takes its customers with it', async () => {
        await dataSource.query(
            `UPDATE "employee_manager" SET "isActive" = false WHERE "erpId" = 'deep'`,
        );
        expect(await visible()).toEqual(['cp-branch-a', 'cp-lead-b']);
    });

    it('a subordinate moved out of the hierarchy stops adding customers', async () => {
        await dataSource.query(
            `UPDATE "employee_manager" SET "managerErpIds" = '{}' WHERE "erpId" = 'lead'`,
        );
        expect(await visible()).toEqual(['cp-branch-a']);
    });

    it('scope all is unchanged', async () => {
        scopeKind = 'all';
        expect(await visible()).toHaveLength(6);
    });

    it('scope own does not gain the team', async () => {
        scopeKind = 'own';
        expect(await visible()).toEqual([]);
    });
});

describe('myTeam filter and the territory write opt-in (#467)', () => {
    const mutationCtx = {
        activeUserId: 'user-1',
        userHasPermissions: () => true,
        req: { body: { query: 'mutation { addTerritoryMembers(territoryId: 1) { id } }' } },
    } as unknown as RequestContext;
    const erpIdsOf = async (ctx: RequestContext, withTeam: boolean): Promise<string[]> =>
        (await (await counterparties.visibleFilteredQb(ctx, {}, withTeam)).getMany())
            .map(c => c.erpId)
            .sort();

    it('myTeam narrows to the team of the viewer inside the visible set', async () => {
        const page = await counterparties.findVisiblePage(freshCtx(), { myTeam: true });
        expect(page.items.map(c => c.erpId).sort()).toEqual([
            'cp-deep-c',
            'cp-deep-unsorted',
            'cp-lead-b',
        ]);
        expect(page.totalItems).toBe(3);
    });

    it('a mutation sees the team only when the caller opts in', async () => {
        expect(await erpIdsOf(mutationCtx, false)).toEqual(['cp-branch-a']);
        expect(await erpIdsOf(mutationCtx, true)).toEqual([
            'cp-branch-a',
            'cp-deep-c',
            'cp-deep-unsorted',
            'cp-lead-b',
        ]);
    });
});

describe('the hierarchy never grants a write (#467)', () => {
    it('a mutation request resolves the plain branch scope', async () => {
        const mutation = {
            activeUserId: 'user-1',
            userHasPermissions: () => true,
            req: { body: { query: 'mutation { updateCounterparty(id: 1) { id } }' } },
        } as unknown as RequestContext;
        expect((await counterparties.findVisible(mutation)).map(c => c.erpId).sort()).toEqual([
            'cp-branch-a',
        ]);
    });

    it('a team customer of another branch is not writable, a branch one is', async () => {
        const scope = await accessScope.resolveCounterpartyScope(freshCtx());
        expect(scope.teamManagerIds).toContain(String(adminIds.deep));
        expect(await visible()).toContain('cp-deep-c');
        const write = (assignedManagerId: string, branchId: string | null): Promise<void> =>
            accessScope.assertCounterpartyWritable(freshCtx(), {
                assignedManagerId,
                departmentId: null,
                branchId,
            });
        await expect(write(String(adminIds.deep), 'branch-c')).rejects.toThrow();
        await expect(write(String(adminIds.lead), 'branch-b')).rejects.toThrow();
        await expect(write(String(adminIds.peer), 'branch-a')).resolves.toBeUndefined();
    });
});

describe('the lookup before a write never carries the team, whatever the request (#522)', () => {
    const kinds: Array<[string, string | undefined]> = [
        ['a query', '{ counterparties { items { id } } }'],
        ['a mutation', 'mutation { updateCounterparty(id: 1) { id } }'],
        ['a job without a document', undefined],
    ];

    it.each(kinds)(
        '%s: the default lookup finds the branch customer, not the subordinate one',
        async (_k, query) => {
            const ctx = {
                activeUserId: 'user-1',
                userHasPermissions: () => true,
                req: query ? { body: { query } } : undefined,
            } as unknown as RequestContext;
            const id = async (erpId: string): Promise<number> =>
                (await dataSource.getRepository(TestCounterparty).findOneByOrFail({ erpId })).id;
            expect(
                await counterparties.findOneVisible(ctx, await id('cp-branch-a')),
            ).not.toBeNull();
            expect(await counterparties.findOneVisible(ctx, await id('cp-deep-c'))).toBeNull();
            expect(
                await counterparties.findOneVisible(ctx, await id('cp-deep-c'), true),
            ).not.toBeNull();
            expect((await counterparties.findVisible(ctx)).map(c => c.erpId)).toEqual([
                'cp-branch-a',
            ]);
        },
    );

    it('a read inside a mutation sees the same rows as the list when it asks for the team', async () => {
        const mutation = {
            activeUserId: 'user-1',
            userHasPermissions: () => true,
            req: { body: { query: 'mutation { createPartner(id: 1) { id } }' } },
        } as unknown as RequestContext;
        expect(
            (await (await counterparties.visibleFilteredQb(mutation, {}, true)).getMany())
                .map(c => c.erpId)
                .sort(),
        ).toEqual(await visible());
    });
});

describe('a batch lookup by id', () => {
    it('returns only the asked rows the caller may see, and refuses an unbounded batch', async () => {
        const rows = await dataSource.getRepository(TestCounterparty).find();
        const idOf = (erpId: string): string => String(rows.find(r => r.erpId === erpId)!.id);
        const page = await counterparties.findVisiblePage(freshCtx(), {
            ids: [idOf('cp-lead-b'), idOf('cp-head-b')],
            take: 2,
        });
        expect(page.items.map(c => c.erpId)).toEqual(['cp-lead-b']);
        await expect(
            counterparties.findVisiblePage(freshCtx(), {
                ids: Array.from({ length: 201 }, (_, i) => String(i + 1)),
            }),
        ).rejects.toThrow(/At most 200 ids/);
    });
});
