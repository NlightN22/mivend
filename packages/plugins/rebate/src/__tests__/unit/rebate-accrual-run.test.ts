import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { RebateAccrualRunService } from '../../rebate-accrual-run.service';

const ctx = {} as RequestContext;

function service(
    rows: Array<{ id: number; uuid: string }>,
    accrue: (ctx: RequestContext, uuid: string, today: string) => Promise<string>,
): RebateAccrualRunService {
    const query = vi.fn().mockResolvedValue([]).mockResolvedValueOnce(rows);
    const connection = { getRepository: () => ({ query }) };
    return new RebateAccrualRunService(
        connection as never,
        { accrue } as never,
        {} as never,
        {} as never,
    );
}

describe('RebateAccrualRunService', () => {
    it('counts a failing agreement as failed, not unknown, and goes on with the others', async () => {
        const accrue = vi.fn(async (_c: RequestContext, uuid: string) => {
            if (uuid === 'bad') throw new Error('analytics exploded');
            return 'accrued';
        });
        const result = await service(
            [
                { id: 1, uuid: 'bad' },
                { id: 2, uuid: 'good' },
            ],
            accrue,
        ).run(ctx, '2027-01-05');
        expect(result).toMatchObject({ failed: 1, accrued: 1, unknown: 0 });
        expect(accrue).toHaveBeenCalledTimes(2);
    });

    it('counts a participation waiting for the acceptance as skipped and says why', async () => {
        const query = vi
            .fn()
            .mockResolvedValue([])
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ id: 1, uuid: 'p1', programUuid: 'g1' }]);
        const accrueParticipation = vi.fn(async () => 'terms-not-accepted');
        const runner = new RebateAccrualRunService(
            { getRepository: () => ({ query }) } as never,
            { accrueParticipation } as never,
            {} as never,
            {} as never,
        );
        expect(await runner.run(ctx, '2027-01-05')).toMatchObject({
            skipped: 1,
            termsNotAccepted: 1,
            accrued: 0,
            failed: 0,
        });
    });
});
