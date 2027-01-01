import { describe, expect, it, vi } from 'vitest';

import { EquipmentSettlementFailureService } from '../../equipment-settlement/equipment-settlement-failure.service';

describe('EquipmentSettlementFailureService', () => {
    const run = async (
        http: number | null,
        applied: { kind: string } = { kind: 'cancelled' },
    ): Promise<{ out: string; applyResult: ReturnType<typeof vi.fn> }> => {
        const applyResult = vi.fn().mockResolvedValue(applied);
        const out = await new EquipmentSettlementFailureService({ applyResult } as never).onFailed(
            {} as never,
            'act-1',
            http,
            'reason',
        );
        return { out, applyResult };
    };

    it('cancels the act on a refused body', async () => {
        const { out, applyResult } = await run(400);
        expect(out).toBe('cancelled');
        expect(applyResult).toHaveBeenCalledWith(expect.anything(), 'act-1', 'cancelled');
    });

    it.each([200, 503, null])('keeps the act for http %s', async http => {
        const { out, applyResult } = await run(http);
        expect(out).toBe('kept');
        expect(applyResult).not.toHaveBeenCalled();
    });

    it('reports kept when the act is no longer pending', async () => {
        expect((await run(400, { kind: 'ignored' })).out).toBe('kept');
    });
});
