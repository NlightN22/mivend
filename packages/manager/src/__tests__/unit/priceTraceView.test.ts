import { describe, expect, it } from 'vitest';
import { candidate, trace } from './priceTraceFixtures';
import { stalenessOf, stepsOf, traceByLine } from '../../utils/priceTraceView';

describe('stepsOf', () => {
    it('lists the steps in waterfall order and drops empty ones', () => {
        const steps = stepsOf(
            trace({
                candidates: [
                    candidate({ ruleId: 'op', step: 'operative' }),
                    candidate({ kind: 'setup', ruleId: 'st', step: 'special-terms' }),
                ],
            }),
        );
        expect(steps.map(s => s.step)).toEqual(['special-terms', 'operative']);
    });

    it('puts applicable candidates first, then the larger percent', () => {
        const [step] = stepsOf(
            trace({
                candidates: [
                    candidate({
                        ruleId: 'no',
                        applicable: false,
                        percent: 20,
                        reason: 'condition-not-reached',
                    }),
                    candidate({ ruleId: 'small', percent: 3 }),
                    candidate({ ruleId: 'big', percent: 7, reason: 'won', stepWinner: true }),
                ],
            }),
        );
        expect(step.candidates.map(c => c.candidate.ruleId)).toEqual(['big', 'small', 'no']);
        expect(step.candidates[0]).toMatchObject({ won: true, stepWinner: true });
        expect(step.candidates[2].won).toBe(false);
    });

    it('falls back to the step of the kind when an older trace stored none', () => {
        const steps = stepsOf(
            trace({
                candidates: [
                    candidate({ kind: 'promo', step: null, stepWinner: null }),
                    candidate({ kind: 'grant', step: null }),
                ],
            }),
        );
        expect(steps.map(s => s.step)).toEqual(['marketing', 'operative']);
        expect(steps[0].candidates[0].stepWinner).toBe(false);
    });
});

describe('stalenessOf and traceByLine', () => {
    it('maps the server flags without recomputing', () => {
        expect(
            stalenessOf(
                trace({
                    matchesCurrentPrice: false,
                    setMatchesCurrentPrices: false,
                    captureMismatch: true,
                }),
            ),
        ).toEqual({ priceChanged: true, setChanged: true, mismatch: true });
        expect(stalenessOf(trace())).toEqual({
            priceChanged: false,
            setChanged: false,
            mismatch: false,
        });
    });

    it('indexes the traces by order line', () => {
        const map = traceByLine([trace({ orderLineId: 'a' }), trace({ orderLineId: 'b' })]);
        expect([...map.keys()]).toEqual(['a', 'b']);
    });
});
