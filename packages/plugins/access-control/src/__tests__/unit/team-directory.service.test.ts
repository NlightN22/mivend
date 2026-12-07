import { describe, expect, it, vi } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import type { AccessScopeService } from '../../access-scope.service';
import type { DepartmentService } from '../../department.service';
import type { ErpUserService } from '../../erp-user.service';
import type { PositionService } from '../../position.service';
import type { TeamAdministratorService } from '../../team-administrator.service';
import { TeamDirectoryService } from '../../team-directory.service';

const ctx = { userHasPermissions: () => true } as unknown as RequestContext;
const operatorCtx = { userHasPermissions: () => false } as unknown as RequestContext;

interface Built {
    service: TeamDirectoryService;
    qb: Record<string, unknown>;
}

function build(
    admins: unknown[],
    visibility: 'all' | 'department',
    ownDepartmentId = 'dept-sales',
    subordinateIds: string[] = [],
): Built {
    const qb: Record<string, unknown> = {};
    for (const m of ['andWhere', 'leftJoinAndSelect', 'orderBy', 'skip', 'take']) {
        qb[m] = vi.fn().mockReturnValue(qb);
    }
    qb.getManyAndCount = vi.fn().mockResolvedValue([admins, admins.length]);
    qb.getCount = vi.fn().mockResolvedValue(7);
    const connection = {
        getRepository: () => ({ createQueryBuilder: () => qb }),
    } as unknown as TransactionalConnection;
    const service = new TeamDirectoryService(
        connection,
        {
            resolveBranch: async () => ({ kind: 'branch', branchId: 'branch-a', subordinateIds }),
        } as unknown as TeamAdministratorService,
        {
            getOwnDepartmentId: async () => ownDepartmentId,
            resolveTeamVisibilityScope: async () => ({ kind: visibility }),
        } as unknown as AccessScopeService,
        {
            findAll: async () => [{ erpId: 'dept-sales', name: 'Sales' }],
        } as unknown as DepartmentService,
        {
            findPositionErpIds: async () => new Map([['u-1', 'pos-1']]),
        } as unknown as ErpUserService,
        {
            findNamesByErpIds: async () => new Map([['pos-1', 'Sales operator']]),
        } as unknown as PositionService,
    );
    return { service, qb };
}

function admin(
    id: number,
    departmentId: string | null,
    deletedAt: Date | null = null,
): Record<string, unknown> {
    return {
        id,
        firstName: 'First',
        lastName: `Last${id}`,
        deletedAt,
        customFields: { departmentId, branchId: 'branch-a', erpId: `u-${id}` },
        user: { roles: [{ code: 'manager' }] },
    };
}

describe('TeamDirectoryService.findPage', () => {
    it('masks names outside the own department, keeps department, position and active flag', async () => {
        const { service } = build(
            [admin(1, 'dept-sales'), admin(2, 'dept-stock', new Date())],
            'department',
        );

        const { items } = await service.findPage(ctx, {});

        expect(items[0]).toMatchObject({
            lastName: 'Last1',
            departmentName: 'Sales',
            position: 'Sales operator',
            active: true,
        });
        expect(items[1]).toMatchObject({
            firstName: null,
            lastName: null,
            departmentId: 'dept-stock',
            departmentName: null,
            active: false,
        });
    });

    it('shows every name when teamVisibility is all', async () => {
        const { service } = build([admin(2, 'dept-stock')], 'all');

        expect((await service.findPage(ctx, {})).items[0].lastName).toBe('Last2');
    });

    it('the branch scope also takes the subordinates of any branch', async () => {
        const { service, qb } = build([admin(1, 'dept-sales')], 'all', 'dept-sales', ['7', '9']);

        await service.findPage(ctx, {});

        expect(qb.andWhere).toHaveBeenCalledWith(
            '(a.customFields.branchId = :scopeBranch OR a.id IN (:...scopeSubordinates))',
            { scopeBranch: 'branch-a', scopeSubordinates: ['7', '9'] },
        );
    });

    it('shows the name of a subordinate of another department', async () => {
        const { service } = build([admin(1, 'dept-stock')], 'department', 'dept-sales', ['1']);

        expect((await service.findPage(ctx, {})).items[0].lastName).toBe('Last1');
    });

    it('keeps the name of a non-subordinate of another department masked', async () => {
        const { service } = build([admin(1, 'dept-stock')], 'department', 'dept-sales', ['2']);

        expect((await service.findPage(ctx, {})).items[0].lastName).toBeNull();
    });

    it('take 0 runs a bare count without joins', async () => {
        const { service, qb } = build([], 'all');

        expect(await service.findPage(ctx, { take: 0 })).toEqual({ items: [], totalItems: 7 });
        expect(qb.leftJoinAndSelect).not.toHaveBeenCalled();
    });

    it('without ManageAdministratorLifecycle: live rows only, inactive filter is empty, take is capped', async () => {
        const { service, qb } = build([admin(1, 'dept-sales')], 'all');

        await service.findPage(operatorCtx, { take: 1000 });
        expect(qb.andWhere).toHaveBeenCalledWith('a.deletedAt IS NULL');
        expect(qb.take).toHaveBeenCalledWith(100);

        expect(await service.findPage(operatorCtx, { filter: { statuses: ['inactive'] } })).toEqual(
            {
                items: [],
                totalItems: 0,
            },
        );
        expect(qb.getManyAndCount).toHaveBeenCalledTimes(1);

        vi.mocked(qb.andWhere as () => unknown).mockClear();
        await service.findPage(ctx, {});
        expect(qb.andWhere).not.toHaveBeenCalledWith('a.deletedAt IS NULL');
    });

    it('rejects an unknown status instead of building SQL from it', async () => {
        const { service } = build([admin(1, 'dept-sales')], 'all');
        const bad = { filter: { excludeStatuses: ['constructor'] } } as never;
        await expect(service.findPage(operatorCtx, bad)).rejects.toThrow(/Unknown filter value/);
    });
});
