import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';
import type {
    AdministratorService,
    EventBus,
    ListQueryBuilder,
    RequestContext,
    TransactionalConnection,
    UserService,
} from '@vendure/core';

import { AdministratorActivationService } from '../../administrator-activation.service';

function createMockRepo(): Record<string, ReturnType<typeof vi.fn>> {
    return {
        findOne: vi.fn(),
        save: vi.fn(async (x: unknown) => x),
        update: vi.fn(),
    } as unknown as Record<string, ReturnType<typeof vi.fn>>;
}

describe('AdministratorActivationService', () => {
    let repo: ReturnType<typeof createMockRepo>;
    let administratorService: { softDelete: ReturnType<typeof vi.fn> };
    let listQueryBuilder: { build: ReturnType<typeof vi.fn> };
    let userService: { softDelete: ReturnType<typeof vi.fn> };
    let eventBus: { publish: ReturnType<typeof vi.fn> };
    let service: AdministratorActivationService;
    const ctx = {} as unknown as RequestContext;

    beforeEach(() => {
        repo = createMockRepo();
        const connection = { getRepository: () => repo };
        administratorService = { softDelete: vi.fn() };
        listQueryBuilder = { build: vi.fn() };
        userService = { softDelete: vi.fn() };
        eventBus = { publish: vi.fn() };
        service = new AdministratorActivationService(
            connection as unknown as TransactionalConnection,
            administratorService as unknown as AdministratorService,
            listQueryBuilder as unknown as ListQueryBuilder,
            userService as unknown as UserService,
            eventBus as unknown as EventBus,
        );
    });

    describe('syncFromErp', () => {
        it('is a no-op when no Administrator is linked to this erpId', async () => {
            repo.findOne.mockResolvedValue(null);

            await service.syncFromErp(ctx, 'user-unknown', false);

            expect(administratorService.softDelete).not.toHaveBeenCalled();
        });

        it('soft-deletes a linked, currently-active Administrator when the ERP reports inactive', async () => {
            repo.findOne.mockResolvedValue({ id: 'admin-1', deletedAt: null });

            await service.syncFromErp(ctx, 'user-1', false);

            expect(administratorService.softDelete).toHaveBeenCalledWith(ctx, 'admin-1');
        });

        it('does not soft-delete twice when already deactivated', async () => {
            repo.findOne.mockResolvedValue({ id: 'admin-1', deletedAt: new Date() });

            await service.syncFromErp(ctx, 'user-1', false);

            expect(administratorService.softDelete).not.toHaveBeenCalled();
        });

        it('reactivates a soft-deleted Administrator when the ERP reports active again', async () => {
            repo.findOne
                .mockResolvedValueOnce({ id: 'admin-1', deletedAt: new Date() }) // findByErpId
                .mockResolvedValueOnce({
                    id: 'admin-1',
                    deletedAt: new Date(),
                    user: { id: 'user-1' },
                }); // reactivate lookup

            await service.syncFromErp(ctx, 'user-1', true);

            expect(repo.save).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'admin-1', deletedAt: null }),
            );
            expect(repo.update).toHaveBeenCalledWith({ id: 'user-1' }, { deletedAt: null });
        });

        it('does not reactivate an Administrator that is already active', async () => {
            repo.findOne.mockResolvedValue({ id: 'admin-1', deletedAt: null });

            await service.syncFromErp(ctx, 'user-1', true);

            expect(repo.save).not.toHaveBeenCalled();
        });
    });

    describe('setActive (manual override)', () => {
        it('throws when the Administrator does not exist', async () => {
            repo.findOne.mockResolvedValue(null);

            await expect(service.setActive(ctx, 'admin-missing', false)).rejects.toThrow();
        });

        it('soft-deletes the administrator and its user without core visibility checks, and publishes the event', async () => {
            const admin = { id: 'admin-1', deletedAt: null, user: { id: 7, roles: [] } };
            repo.findOne.mockResolvedValue(admin);

            await service.setActive(ctx, 'admin-1', false);

            expect(repo.update).toHaveBeenCalledWith(
                { id: 'admin-1' },
                { deletedAt: expect.any(Date) },
            );
            expect(userService.softDelete).toHaveBeenCalledWith(ctx, 7);
            expect(eventBus.publish).toHaveBeenCalledTimes(1);
            expect(administratorService.softDelete).not.toHaveBeenCalled();
        });

        it("refuses to deactivate the caller's own account", async () => {
            repo.findOne.mockResolvedValue({
                id: 'admin-1',
                deletedAt: null,
                user: { id: 7, roles: [] },
            });
            const own = { activeUserId: 7 } as unknown as RequestContext;

            await expect(service.setActive(own, 'admin-1', false)).rejects.toThrow();
            expect(userService.softDelete).not.toHaveBeenCalled();
        });

        it('refuses to deactivate a superadmin account', async () => {
            repo.findOne.mockResolvedValue({
                id: 'admin-1',
                deletedAt: null,
                user: { id: 7, roles: [{ code: '__super_admin_role__' }] },
            });
            const other = { activeUserId: 8 } as unknown as RequestContext;

            await expect(service.setActive(other, 'admin-1', false)).rejects.toThrow();
            expect(userService.softDelete).not.toHaveBeenCalled();
            expect(repo.update).not.toHaveBeenCalled();
        });

        it('lets another user deactivate the account', async () => {
            repo.findOne.mockResolvedValue({
                id: 'admin-1',
                deletedAt: null,
                user: { id: 7, roles: [] },
            });
            const other = { activeUserId: 8 } as unknown as RequestContext;

            await service.setActive(other, 'admin-1', false);

            expect(userService.softDelete).toHaveBeenCalledWith(other, 7);
        });

        it('reactivates a deactivated Administrator when isActive=true', async () => {
            repo.findOne
                .mockResolvedValueOnce({ id: 'admin-1', deletedAt: new Date() })
                .mockResolvedValueOnce({
                    id: 'admin-1',
                    deletedAt: new Date(),
                    user: { id: 'user-1' },
                });

            await service.setActive(ctx, 'admin-1', true);

            expect(repo.save).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'admin-1', deletedAt: null }),
            );
        });
    });

    describe('findDeactivated', () => {
        it('queries with soft-deleted rows included, filtered to deletedAt set, regardless of erpId', async () => {
            const qb = {
                alias: 'administrator',
                withDeleted: vi.fn(),
                andWhere: vi.fn(),
                getManyAndCount: vi.fn(async () => [[{ id: 'admin-1' }], 1]),
            };
            qb.withDeleted.mockReturnValue(qb);
            qb.andWhere.mockReturnValue(qb);
            listQueryBuilder.build.mockReturnValue(qb);

            const result = await service.findDeactivated(ctx);

            expect(qb.withDeleted).toHaveBeenCalled();
            expect(qb.andWhere).toHaveBeenCalledWith('administrator.deletedAt IS NOT NULL');
            expect(qb.andWhere).not.toHaveBeenCalledWith(
                'administrator.customFieldsErpid IS NOT NULL',
            );
            expect(result).toEqual({ items: [{ id: 'admin-1' }], totalItems: 1 });
        });
    });

    describe('findAllWithStatus', () => {
        interface MockQbResult {
            alias: string;
            withDeleted: Mock;
            andWhere: Mock;
            getManyAndCount: Mock<(...args: []) => Promise<(number | { id: string }[])[]>>;
        }

        function mockQb(): MockQbResult {
            const qb = {
                alias: 'administrator',
                withDeleted: vi.fn(),
                andWhere: vi.fn(),
                getManyAndCount: vi.fn(async () => [[{ id: 'admin-1' }], 1]),
            };
            qb.withDeleted.mockReturnValue(qb);
            qb.andWhere.mockReturnValue(qb);
            return qb;
        }

        it('includes soft-deleted rows and applies no status predicate for "all" (undefined)', async () => {
            const qb = mockQb();
            listQueryBuilder.build.mockReturnValue(qb);

            const result = await service.findAllWithStatus(ctx, undefined, undefined);

            expect(qb.withDeleted).toHaveBeenCalled();
            expect(qb.andWhere).not.toHaveBeenCalled();
            expect(result).toEqual({ items: [{ id: 'admin-1' }], totalItems: 1 });
        });

        it('filters to deletedAt IS NULL for status=active', async () => {
            const qb = mockQb();
            listQueryBuilder.build.mockReturnValue(qb);

            await service.findAllWithStatus(ctx, undefined, ['active']);

            expect(qb.andWhere).toHaveBeenCalledWith('administrator.deletedAt IS NULL');
        });

        it('filters to deletedAt IS NOT NULL for status=inactive', async () => {
            const qb = mockQb();
            listQueryBuilder.build.mockReturnValue(qb);

            await service.findAllWithStatus(ctx, undefined, undefined, ['active']);

            expect(qb.andWhere).toHaveBeenCalledWith('administrator.deletedAt IS NOT NULL');
        });

        it('applies department and branch in / notIn lists, the empty string is Not specified', async () => {
            const qb = mockQb();
            listQueryBuilder.build.mockReturnValue(qb);

            await service.findAllWithStatus(ctx, undefined, undefined, undefined, {
                departmentIds: ['d1', ''],
                excludeBranchIds: ['b1'],
            });

            const sql = qb.andWhere.mock.calls.map(c => String(c[0])).join('\n');
            expect(sql).toContain('administrator.customFields.departmentId');
            expect(sql).toContain('administrator.customFields.branchId');
            expect(qb.andWhere).toHaveBeenCalledWith(expect.any(String), {
                departmentIn: ['d1'],
            });
        });

        it('matches nothing when every status is excluded and keeps both as no predicate', async () => {
            const qb = mockQb();
            listQueryBuilder.build.mockReturnValue(qb);

            await service.findAllWithStatus(ctx, undefined, undefined, ['active', 'inactive']);
            expect(qb.andWhere).toHaveBeenCalledWith('1 = 0');
            qb.andWhere.mockClear();
            await service.findAllWithStatus(ctx, undefined, ['active', 'inactive']);
            expect(qb.andWhere).not.toHaveBeenCalled();
        });
    });
});
