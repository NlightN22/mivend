import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { PriceTraceScopeService } from '../../price-trace-scope.service';
import type { TraceCandidate } from '../../price-trace';

const ctx = {} as RequestContext;
const candidate = (ruleId: string): TraceCandidate => ({
    kind: 'setup',
    ruleId,
    ruleVersion: 'v',
    percent: 5,
    applicable: true,
    reason: '',
});

const evaluation = (scopeUuid: string, result: 'matched' | 'not_matched') => ({
    scopeUuid,
    scopeVersion: 3,
    definitionVersions: { brand: 2 },
    subjects: [
        {
            subjectId: 10,
            result,
            criteria: [
                {
                    sliceKey: 'brand',
                    operator: 'in',
                    exclude: false,
                    result,
                    reason: 'brand check',
                },
            ],
        },
    ],
});

describe('PriceTraceScopeService.annotate', () => {
    it('evaluates each distinct scope once and pins version and criterion reasons on every candidate', async () => {
        const evaluate = vi.fn(async (_c: unknown, uuid: string) =>
            evaluation(uuid, uuid === 'scope-a' ? 'matched' : 'not_matched'),
        );
        const service = new PriceTraceScopeService({ evaluate } as never);
        const [a1, a2, b] = [candidate('a1'), candidate('a2'), candidate('b')];

        await service.annotate(
            ctx,
            [
                { candidate: a1, scopeUuid: 'scope-a' },
                { candidate: a2, scopeUuid: 'scope-a' },
                { candidate: b, scopeUuid: 'scope-b' },
            ],
            10,
        );

        expect(evaluate).toHaveBeenCalledTimes(2);
        expect(evaluate).toHaveBeenCalledWith(ctx, 'scope-a', [10]);
        expect(a1.scope).toMatchObject({
            uuid: 'scope-a',
            version: 3,
            definitionVersions: { brand: 2 },
            result: 'matched',
        });
        expect(a2.scope).toEqual(a1.scope);
        expect(b.scope?.result).toBe('not_matched');
        expect(b.scope?.criteria[0].reason).toBe('brand check');
    });

    it('reports unknown when the evaluation has no answer for the subject', async () => {
        const evaluate = vi.fn(async () => ({ ...evaluation('s', 'matched'), subjects: [] }));
        const service = new PriceTraceScopeService({ evaluate } as never);
        const c = candidate('x');
        await service.annotate(ctx, [{ candidate: c, scopeUuid: 's' }], 10);
        expect(c.scope).toMatchObject({ result: 'unknown', criteria: [] });
    });

    it('does nothing and calls nothing for rules without a scope', async () => {
        const evaluate = vi.fn();
        await new PriceTraceScopeService({ evaluate } as never).annotate(ctx, [], 10);
        expect(evaluate).not.toHaveBeenCalled();
    });
});
