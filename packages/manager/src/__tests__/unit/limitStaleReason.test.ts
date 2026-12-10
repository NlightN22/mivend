import { describe, expect, it } from 'vitest';
import enLimit from '../../i18n/en/contractLimit';
import ruLimit from '../../i18n/ru/contractLimit';
import { staleReasonParts } from '../../api/limitStaleReason';

type Fact = NonNullable<Parameters<typeof staleReasonParts>[0]['statusReasonFacts']>[number];
const fact = (over: Partial<Fact> = {}): Fact => ({
    contractName: 'Main',
    contractNumber: 'N-1',
    figure: 'amount' as const,
    capLevel: null,
    exceededBy: null,
    ...over,
});

const leaf = (tree: unknown, path: string): unknown =>
    path
        .split('.')
        .reduce<unknown>((n, k) => (n as Record<string, unknown> | undefined)?.[k], tree);

describe('staleReasonParts', () => {
    it('maps every code and cap to a key that exists in both languages', () => {
        const parts = [
            ...(staleReasonParts({
                statusReasonCode: 'CONTRACT_MISSING',
                statusReasonFacts: [fact()],
            }) ?? []),
            ...(staleReasonParts({
                statusReasonCode: 'BASELINE_CHANGED',
                statusReasonFacts: [fact(), fact({ figure: 'days' })],
            }) ?? []),
            ...(staleReasonParts({
                statusReasonCode: 'CAP_EXCEEDED',
                statusReasonFacts: [
                    fact({ capLevel: 'partner', exceededBy: 100 }),
                    fact({ capLevel: 'partner', figure: 'days', exceededBy: 3 }),
                    fact({ capLevel: 'counterparty', figure: 'days', exceededBy: 2 }),
                    fact({ capLevel: 'partner', exceededBy: null }),
                ],
            }) ?? []),
        ];
        expect(parts).toHaveLength(7);
        for (const p of parts) {
            const path = p.key.replace('contracts.limit.', '');
            expect(leaf(enLimit, path), p.key).toEqual(expect.any(String));
            expect(leaf(ruLimit, path), p.key).toEqual(expect.any(String));
        }
    });

    it('carries the facts into the parameters', () => {
        const [p] = staleReasonParts({
            statusReasonCode: 'CAP_EXCEEDED',
            statusReasonFacts: [fact({ capLevel: 'partner', exceededBy: 100 })],
        })!;
        expect(p).toMatchObject({ excess: 100, money: true, name: 'Main' });
    });

    it.each([
        [null, null],
        ['SOMETHING_NEW', [fact()]],
        ['CAP_EXCEEDED', null],
        ['CAP_EXCEEDED', []],
    ])('falls back to the stored text for %s', (code, facts) => {
        expect(
            staleReasonParts({ statusReasonCode: code, statusReasonFacts: facts as never }),
        ).toBeNull();
    });
});
