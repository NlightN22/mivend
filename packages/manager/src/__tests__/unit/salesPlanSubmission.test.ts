import { describe, expect, it } from 'vitest';
import type { SalesPlanPart } from '../../api/salesPlans';
import { planSubmission } from '../../utils/salesPlanSubmission';

const part = (status: string, topLevel = true, revision = 1): SalesPlanPart =>
    ({ status, topLevel, revision }) as SalesPlanPart;

describe('planSubmission', () => {
    it('shows nothing and offers submit while nothing was sent', () => {
        expect(planSubmission([part('draft', true, 0)])).toEqual({
            shown: [],
            pending: false,
            nothingToSubmit: false,
        });
    });

    it('has nothing left when every top part is sent or approved', () => {
        const state = planSubmission([part('submitted'), part('approved')]);
        expect(state).toMatchObject({ pending: true, nothingToSubmit: true });
        expect(state.shown).toHaveLength(2);
    });

    it.each(['returned', 'rejected', 'draft'])('offers submit for a %s top part', status => {
        expect(planSubmission([part('submitted'), part(status)]).nothingToSubmit).toBe(false);
    });

    it('lists a sent part below, without counting it as the top one', () => {
        const state = planSubmission([part('draft', true, 0), part('submitted', false)]);
        expect(state).toMatchObject({ pending: true, nothingToSubmit: false });
        expect(state.shown).toHaveLength(2);
    });

    it('leaves the choice to the server when no top part is visible', () => {
        expect(planSubmission([]).nothingToSubmit).toBe(false);
    });

    it('shows the parts the caller can send, or is told to wait for, before anything went up', () => {
        const sendable = { ...part('draft', false, 0), canSubmit: true } as SalesPlanPart;
        const waiting = {
            ...part('draft', false, 0),
            blockedReason: 'CHILDREN_NOT_APPROVED',
        } as SalesPlanPart;
        const foreign = { ...part('draft', false, 0), blockedReason: 'NOT_OWNER' } as SalesPlanPart;
        expect(planSubmission([sendable, waiting, foreign]).shown).toEqual([sendable, waiting]);
    });
});
