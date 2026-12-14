import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { RebateScopePort } from '@mivend/plugin-rebate';

import { RebateScopeAdapter } from '../rebate-scope.adapter';

const ctx = {} as RequestContext;
const adapter = (result: string | undefined) => {
    const evaluate = vi.fn(async () => ({
        subjects: result === undefined ? [] : [{ subjectId: 1, result }],
    }));
    const port = new RebateScopePort();
    const instance = new RebateScopeAdapter({ evaluate } as never, port, {} as never, {} as never);
    return { instance, port, evaluate };
};

describe('RebateScopeAdapter', () => {
    it('answers matched and not_matched as they are and everything else as unknown', async () => {
        for (const [raw, expected] of [
            ['matched', 'matched'],
            ['not_matched', 'not_matched'],
            ['unknown', 'unknown'],
            [undefined, 'unknown'],
        ] as const) {
            expect(await adapter(raw).instance.evaluatePartner(ctx, 'scope', 7)).toBe(expected);
        }
    });

    it('asks as the caller with access enforced and registers itself on the port at start', async () => {
        const { instance, port, evaluate } = adapter('matched');
        expect(await port.evaluatePartner(ctx, 'scope', 7)).toBe('unknown');
        instance.onApplicationBootstrap();
        expect(await port.evaluatePartner(ctx, 'scope', 7)).toBe('matched');
        expect(evaluate).toHaveBeenCalledWith(ctx, 'scope', [7], { enforceAccess: true });
    });
});
