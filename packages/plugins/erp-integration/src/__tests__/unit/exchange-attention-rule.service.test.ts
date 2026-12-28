import { testRequestContext } from 'shared';
import { describe, expect, it, vi } from 'vitest';

import { FALLBACK_ATTENTION_RULES } from '../../exchange-attention-rule';
import { ExchangeAttentionRuleService } from '../../exchange-attention-rule.service';

function build(rows: { code: string; value: number }[]): {
    service: ExchangeAttentionRuleService;
    save: ReturnType<typeof vi.fn>;
    existing: { current: object | null };
} {
    const save = vi.fn(async (row: unknown) => row);
    const existing: { current: object | null } = { current: null };
    const repo = {
        find: vi.fn().mockResolvedValue(rows),
        findOneBy: vi.fn(async () => existing.current),
        create: (row: object) => row,
        save,
    };
    const service = new ExchangeAttentionRuleService({
        getRepository: () => repo,
    } as never);
    return { service, save, existing };
}

describe('ExchangeAttentionRuleService', () => {
    it('reads each threshold from its row and falls back only for a missing row', async () => {
        const { service } = build([
            { code: 'outbox.retries-above', value: 9 },
            { code: 'unsent.waiting-older-than-minutes', value: 60 },
        ]);
        const rules = await service.rules(testRequestContext);
        expect(rules.outbox).toEqual({
            pendingOlderThanMinutes: FALLBACK_ATTENTION_RULES.outbox.pendingOlderThanMinutes,
            retriesAbove: 9,
        });
        expect(rules.unsent.waitingOlderThanMinutes).toBe(60);
        expect(rules.inbox).toEqual(FALLBACK_ATTENTION_RULES.inbox);
    });

    it.each([
        ['an unknown code', 'outbox.nope', 5],
        ['zero', 'outbox.retries-above', 0],
        ['a negative value', 'outbox.retries-above', -1],
        ['a fraction', 'outbox.retries-above', 1.5],
        ['a value above the bound', 'outbox.retries-above', 100_001],
    ])('refuses %s and writes nothing', async (_label, code, value) => {
        const { service, save } = build([]);
        await expect(service.set(testRequestContext, code, value)).rejects.toThrow();
        expect(save).not.toHaveBeenCalled();
    });

    it('does not save again when the value is unchanged', async () => {
        const { service, save, existing } = build([]);
        existing.current = { code: 'outbox.retries-above', value: 8, updatedAt: new Date() };
        await service.set(testRequestContext, 'outbox.retries-above', 8);
        expect(save).not.toHaveBeenCalled();
    });

    it('writes a valid value by code', async () => {
        const { service, save } = build([]);
        await service.set(testRequestContext, 'outbox.retries-above', 8);
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({ code: 'outbox.retries-above', value: 8 }),
        );
    });
});
