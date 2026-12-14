import { describe, expect, it } from 'vitest';
import type { MarketingActivityDetail } from '../../api/marketing';
import { filledSections } from '../../utils/marketingCardSections';

const base = {
    goal: null,
    budget: null,
    status: 'pending',
    scope: 'all',
    counterpartyIds: null,
    percent: 7,
    productGroup: 'group-a',
    publishedToClient: false,
} as unknown as MarketingActivityDetail;

describe('filledSections', () => {
    it('a fresh activity: mechanics and participants filled, the rest not', () => {
        expect(filledSections(base)).toEqual({
            main: false,
            participants: true,
            mechanics: true,
            economics: false,
            publication: false,
            approval: false,
            results: false,
        });
    });

    it('goal, budget, publication and a settled approval fill their sections; results never', () => {
        const filled = filledSections({
            ...base,
            goal: 'growth',
            budget: 0,
            publishedToClient: true,
            status: 'active',
        });
        expect(filled).toMatchObject({
            main: true,
            economics: true,
            publication: true,
            approval: true,
            results: false,
        });
        expect(filledSections({ ...base, status: 'rejected' }).approval).toBe(true);
        expect(filledSections({ ...base, status: 'returned' }).approval).toBe(false);
    });

    it('named customers need at least one', () => {
        expect(
            filledSections({ ...base, scope: 'customers', counterpartyIds: [] }).participants,
        ).toBe(false);
        expect(
            filledSections({ ...base, scope: 'customers', counterpartyIds: ['1'] }).participants,
        ).toBe(true);
    });
});
