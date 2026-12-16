import { describe, expect, it } from 'vitest';

import { draftToInput, emptyDraft } from '../../utils/rebateDraft';
import { agreementInputIssues } from '../../utils/rebateFormIssues';
import { growthFormFrom, growthToInput } from '../../utils/rebateGrowth';

const filled = () => ({
    ...emptyDraft(),
    templateUuid: 't',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'growth',
    steps: [
        { threshold: '10', rate: '2' },
        { threshold: '20', rate: '4' },
    ],
    goalAmount: '1000',
    growth: { basePeriod: 'previous', minimumBase: '500,50' },
});

describe('growth form', () => {
    it('sends whole-percent steps as they are, the minimum base in minor units and no money goal', () => {
        const input = draftToInput(filled(), 'p', 'RUB');
        expect(input?.scale).toEqual([
            { threshold: 10, ratePercent: 2 },
            { threshold: 20, ratePercent: 4 },
        ]);
        expect(input?.growth).toEqual({ basePeriod: 'previous', minimumBase: 50050 });
        expect(input?.goalAmount).toBeNull();
        expect(input?.assortment).toBeNull();
    });

    it('sends no growth terms for another metric and an empty minimum as none', () => {
        expect(draftToInput({ ...filled(), metric: 'turnover' }, 'p', 'RUB')?.growth).toBeNull();
        expect(growthToInput({ basePeriod: 'year-before', minimumBase: '' })).toEqual({
            basePeriod: 'year-before',
            minimumBase: null,
        });
    });

    it('refuses an unreadable step or minimum before asking the server', () => {
        expect(
            draftToInput({ ...filled(), steps: [{ threshold: '1,5', rate: '2' }] }, 'p', 'RUB'),
        ).toBeNull();
        expect(growthToInput({ basePeriod: 'previous', minimumBase: 'abc' })).toBeNull();
        const codes = agreementInputIssues({
            ...filled(),
            steps: [{ threshold: '', rate: '2' }],
            growth: { basePeriod: 'previous', minimumBase: 'abc' },
        }).map(i => `${i.field}:${i.code}`);
        expect(codes).toEqual(['step-0-threshold:REQUIRED', 'growthMinimumBase:AMOUNT_UNREADABLE']);
    });

    it('reads the stored terms back in currency units', () => {
        expect(growthFormFrom({ basePeriod: 'previous', minimumBase: 50050 })).toEqual({
            basePeriod: 'previous',
            minimumBase: '500.5',
        });
        expect(growthFormFrom(null)).toEqual({ basePeriod: 'year-before', minimumBase: '' });
    });
});
