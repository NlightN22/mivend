import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

import { ErpPosition } from '../../entities/erp-position.entity';
import { PositionRoleDefault } from '../../entities/position-role-default.entity';
import { PositionRoleDefaultService } from '../../position-role-default.service';

const { schema, extra } = testSchemaOptions('position_role_default');
const ctx = testRequestContext;
let dataSource: DataSource;
let service: PositionRoleDefaultService;

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [ErpPosition, PositionRoleDefault]);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ErpPosition, PositionRoleDefault],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE erp_user ("administratorId" varchar, "positionErpId" varchar, status varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE administrator (id int primary key, "deletedAt" timestamp, "userId" int)`,
    );
    await dataSource.query(`CREATE TABLE role (id int primary key, code varchar)`);
    await dataSource.query(`CREATE TABLE user_roles_role ("userId" int, "roleId" int)`);
    const roles = {
        assignableRoles: async () => [{ code: 'manager' }, { code: 'operator' }],
    };
    service = new PositionRoleDefaultService(createTestConnection(dataSource), roles as never);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE position_role_default, erp_position, erp_user, administrator, role, user_roles_role RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO erp_position ("erpId", name, "isActive") VALUES ('p1','Manager for clients',true), ('p2','Manager for key clients',true), ('p3','Warehouse operator',true)`,
    );
    await dataSource.query(`INSERT INTO role (id, code) VALUES (1,'manager'), (2,'operator')`);
});

async function holder(adminId: number, positionErpId: string, roleId: number): Promise<void> {
    await dataSource.query(`INSERT INTO administrator (id, "userId") VALUES ($1, $1)`, [adminId]);
    await dataSource.query(
        `INSERT INTO erp_user ("administratorId","positionErpId",status) VALUES ($1,$2,'linked')`,
        [String(adminId), positionErpId],
    );
    await dataSource.query(`INSERT INTO user_roles_role ("userId","roleId") VALUES ($1,$2)`, [
        adminId,
        roleId,
    ]);
}

describe('PositionRoleDefaultService (real Postgres, #450)', () => {
    it('saves an exact row and a keyword row, updates in place and deletes', async () => {
        await service.save(ctx, { kind: 'position', positionErpId: 'p1', roleCode: 'manager' });
        await service.save(ctx, {
            kind: 'keyword',
            keyword: '  Manager ',
            roleCode: 'manager',
            priority: 5,
        });
        await service.save(ctx, {
            kind: 'keyword',
            keyword: 'manager',
            roleCode: 'operator',
            priority: 7,
        });
        const rows = await service.overview(ctx);
        expect(rows).toHaveLength(2);
        const keyword = rows.find(r => r.kind === 'keyword')!;
        expect(keyword).toMatchObject({
            keyword: 'manager',
            roleCode: 'operator',
            priority: 7,
            matchCount: 2,
        });
        await service.remove(ctx, keyword.id);
        expect(await service.overview(ctx)).toHaveLength(1);
    });

    it('rejects an empty keyword, an unknown role and an unknown position', async () => {
        await expect(
            service.save(ctx, { kind: 'keyword', keyword: ' ', roleCode: 'manager' }),
        ).rejects.toThrow();
        await expect(
            service.save(ctx, { kind: 'keyword', keyword: 'x', roleCode: 'ghost' }),
        ).rejects.toThrow();
        await expect(
            service.save(ctx, { kind: 'position', positionErpId: 'nope', roleCode: 'manager' }),
        ).rejects.toThrow();
        expect(await service.overview(ctx)).toHaveLength(0);
    });

    it('parallel saves of one keyword leave exactly one row', async () => {
        const results = await Promise.allSettled(
            ['manager', 'MANAGER', ' manager '].map((keyword, i) =>
                service.save(ctx, {
                    kind: 'keyword',
                    keyword,
                    roleCode: i % 2 ? 'manager' : 'operator',
                }),
            ),
        );
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        expect(await dataSource.getRepository(PositionRoleDefault).count()).toBe(1);
    });

    it('proposes exact rows, conflicts and keyword candidates from real holders', async () => {
        await holder(1, 'p1', 1);
        await holder(2, 'p2', 1);
        await holder(3, 'p3', 2);
        await holder(4, 'p3', 1);
        const proposal = await service.proposal(ctx);
        expect(proposal.positions.map(p => p.positionErpId).sort()).toEqual(['p1', 'p2']);
        expect(proposal.conflicts.map(c => c.positionErpId)).toEqual(['p3']);
        expect(proposal.keywords).toEqual([
            expect.objectContaining({ keyword: 'manager', roleCode: 'manager', matchCount: 2 }),
        ]);
        expect(await service.overview(ctx)).toEqual([]);
    });

    it('suggests for administrators by their linked position', async () => {
        await holder(1, 'p2', 1);
        await service.save(ctx, { kind: 'keyword', keyword: 'manager', roleCode: 'manager' });
        const map = await service.suggestForAdministrators(ctx, ['1', '99']);
        expect(map.get('1')).toMatchObject({ status: 'suggested', roleCode: 'manager' });
        expect(map.has('99')).toBe(false);
    });
});
