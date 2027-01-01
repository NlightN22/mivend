import { describe, expect, it, vi } from 'vitest';

import {
    EquipmentSettlementFailureService,
    isTerminalFailure,
} from '../../equipment-settlement/equipment-settlement-failure.service';

describe('isTerminalFailure', () => {
    it.each([
        ['failed', 400, true],
        ['failed', 422, true],
        ['failed', 200, true],
        ['failed', 503, false],
        ['failed', 429, false],
        ['failed', 401, false],
        ['failed', null, false],
        ['sent', 400, false],
        ['accepted', null, false],
    ])('%s with http %s is terminal: %s', (status, http, expected) => {
        expect(isTerminalFailure(status, http)).toBe(expected);
    });
});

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
