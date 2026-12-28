import { describe, expect, it } from 'vitest';

import type { CommitmentFulfilmentFieldsFragment } from '../../api/generated/graphql';
import { fulfilmentView } from '../../utils/commitmentFulfilment';

const fact = (
    over: Partial<CommitmentFulfilmentFieldsFragment>,
): CommitmentFulfilmentFieldsFragment => ({
    state: 'ON_TRACK',
    unreachable: false,
    ratio: '1.0500',
    consumed: '105.000',
    planToDate: '100.000',
    projected: '300.000',
    paceRequired: null,
    paceActual: null,
    forecastRatio: '0.5500',
    evaluatedAt: '2026-12-11T05:30:00.000Z',
    decisionResolution: null,
    decisionReason: null,
    decidedAt: null,
    leftOut: null,
    ...over,
});

describe('fulfilmentView', () => {
    it('says "not evaluated yet" without a fact, never a percent', () => {
        expect(fulfilmentView(null)).toMatchObject({ key: 'NONE', percent: null });
        expect(fulfilmentView(undefined)).toMatchObject({ key: 'NONE', percent: null });
    });

    it.each(['UNAVAILABLE', 'STALE'])('shows %s as no data, never 0%', state => {
        const view = fulfilmentView(fact({ state, ratio: '0.0000', unreachable: true }));
        expect(view).toMatchObject({ key: 'NO_DATA', percent: null, unreachable: false });
    });

    it.each([
        ['ON_TRACK', 'success'],
        ['BEHIND', 'warning'],
        ['CRITICAL', 'danger'],
    ])('maps %s to %s with the rounded percent', (state, variant) => {
        expect(fulfilmentView(fact({ state, ratio: '0.4349' }))).toMatchObject({
            key: state,
            variant,
            percent: 43,
        });
    });

    it('keeps the grace period without a percent when there is no ratio', () => {
        expect(fulfilmentView(fact({ state: 'GRACE', ratio: null }))).toMatchObject({
            key: 'GRACE',
            percent: null,
        });
    });

    it('flags an unreachable commitment next to its own state', () => {
        expect(fulfilmentView(fact({ state: 'BEHIND', unreachable: true }))).toMatchObject({
            key: 'BEHIND',
            unreachable: true,
        });
    });

    it('gives the forecast percent only for a judged commitment with a forecast', () => {
        expect(fulfilmentView(fact({ state: 'BEHIND' }))).toMatchObject({ forecastPercent: 55 });
        expect(fulfilmentView(fact({ state: 'GRACE', ratio: null }))).toMatchObject({
            forecastPercent: null,
        });
        expect(fulfilmentView(fact({ state: 'STALE' }))).toMatchObject({ forecastPercent: null });
        expect(fulfilmentView(fact({ forecastRatio: null }))).toMatchObject({
            forecastPercent: null,
        });
    });
});
