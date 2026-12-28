import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryTooLargeError } from 'shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

const bounded = vi.hoisted(() => vi.fn());
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<typeof import('shared')>()),
    ctxQueryBounded: bounded,
}));

import { ReportingHierarchyService } from '../../hierarchy/reporting-hierarchy.service';

const service = (): ReportingHierarchyService =>
    new ReportingHierarchyService({} as unknown as TransactionalConnection);
const request = (): RequestContext => ({}) as unknown as RequestContext;

describe('ReportingHierarchyService.team memo', () => {
    beforeEach(() => {
        bounded.mockReset();
        bounded.mockResolvedValue([{ erpId: 'e1', administratorId: '7' }]);
    });

    it('loads once per request and person, and again for another request or person', async () => {
        const hierarchy = service();
        const ctx = request();
        const first = await hierarchy.team(ctx, 5);
        expect(await hierarchy.team(ctx, '5')).toBe(first);
        expect(first.administratorIds.sort()).toEqual(['5', '7']);
        await hierarchy.team(ctx, 6);
        await hierarchy.team(request(), 5);
        expect(bounded).toHaveBeenCalledTimes(3);
    });

    it('does not keep a failed load', async () => {
        const hierarchy = service();
        const ctx = request();
        bounded.mockRejectedValueOnce(new QueryTooLargeError(5000));
        await expect(hierarchy.team(ctx, 5)).rejects.toBeInstanceOf(QueryTooLargeError);
        await expect(hierarchy.team(ctx, 5)).resolves.toMatchObject({ erpIds: ['e1'] });
        expect(bounded).toHaveBeenCalledTimes(2);
    });
});
