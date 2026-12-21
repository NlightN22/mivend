import { describe, expect, it } from 'vitest';

import { validateDraft, type RebateAgreementDraft } from '../../rebate-agreement-validate';
import { RebateFactPort } from '../../rebate-fact-source';
import { fulfilmentProgress, type CommitmentTerms } from '../../rebate-fulfilment';
import { measureRebate } from '../../rebate-measure';
import { RebateSalesLinesPort, type SalesLine } from '../../rebate-sales-lines';
import { measuredProgress } from '../../rebate-volume';
import { publishIssues } from '../../templates/mechanism-template-validate';
import { MECHANISM_TEMPLATE_CATALOG } from '../../templates/mechanism-template-catalog';

const ctx = {} as never;
const owner = { kind: 'agreement', uuid: 'a' } as const;
const SCALE = [{ threshold: 100, ratePercent: 3 }];
const terms = (patch: Partial<CommitmentTerms> = {}): CommitmentTerms => ({
    number: '1',
    kind: 'amount',
    target: 1000,
    scope: 'contract',
    manufacturerId: null,
    categoryId: null,
    ...patch,
});
const line = (baseAmount: number, weightGrams: number | null = null): SalesLine => ({
    documentId: `d${baseAmount}`,
    documentType: 'sale',
    documentDate: '2027-01-05',
    documentNumber: null,
    baseDocumentId: null,
    productErpId: 'p',
    quantity: 1000,
    baseAmount,
    weightGrams,
});

function measure(
    commitmentTerms: CommitmentTerms,
    rows: SalesLine[] | null,
    paid?: Map<string, number>,
): { result: ReturnType<typeof measureRebate>; asked: unknown[] } {
    const facts = new RebateFactPort();
    const asked: unknown[] = [];
    new RebateSalesLinesPort(facts).register({
        fetch: async (_c, query) => {
            asked.push(query.condition);
            return rows;
        },
    });
    if (paid) facts.usePayments({ available: true, paidShares: async () => paid } as never);
    const document = {
        partnerUuid: 'p',
        currency: 'RUB',
        metric: 'commitment-fulfilment',
        scale: SCALE,
        commitmentTerms,
    };
    const result = measureRebate(facts, ctx, document, '2027-01-01', '2027-03-31', owner);
    return { result, asked };
}

describe('commitment fulfilment', () => {
    it('pays nothing below 100 percent and the one rate from it', async () => {
        const below = await measure(terms(), [line(999)]).result;
        expect(below?.scale).toEqual([]);
        expect(below?.commitment).toMatchObject({ percent: 99, met: false });
        const met = await measure(terms(), [line(1000)]).result;
        expect(met?.scale).toEqual([{ threshold: 0, ratePercent: 3 }]);
        const over = await measure(terms(), [line(5000)]).result;
        expect(over?.scale).toEqual([{ threshold: 0, ratePercent: 3 }]);
        expect(fulfilmentProgress(terms({ kind: 'weight', target: 0.3 }), 0.1 + 0.2).met).toBe(
            true,
        );
    });

    it('asks only for the goods of a brand commitment', async () => {
        const run = measure(terms({ scope: 'brand', manufacturerId: 'm1' }), []);
        await run.result;
        expect(run.asked).toEqual([{ manufacturerIds: ['m1'] }]);
    });

    it('judges a kilogram commitment by weighed goods and pays on their money', async () => {
        const fact = await measure(terms({ kind: 'weight', target: 2 }), [
            line(700, 2000),
            line(500, null),
        ]).result;
        expect(fact).toMatchObject({ amount: 700, volumeKg: 2, unweighedAmount: 500 });
        expect(fact?.commitment).toMatchObject({ achieved: 2, met: true });
    });

    it('counts only the paid part, and an unreadable fact stays unknown', async () => {
        const fact = await measure(terms(), [line(1200)], new Map([['d1200', 0.5]])).result;
        expect(fact?.commitment).toMatchObject({ achieved: 600, met: false });
        expect(await measure(terms(), null).result).toBeNull();
    });

    it('shows the condition as progress, never a money step', async () => {
        const fact = await measure(terms(), [line(500)]).result;
        expect(measuredProgress(fact as never, SCALE, null)).toMatchObject({
            ratePercent: 0,
            missingToNext: null,
            goalPercent: null,
            commitment: { percent: 50 },
        });
    });

    it('takes one step of 100 percent, the commitment link and the whole period', () => {
        const draft: RebateAgreementDraft = {
            partnerUuid: 'p',
            templateUuid: 't',
            currency: 'RUB',
            periodFrom: '2027-01-01',
            periodTo: '2027-03-31',
            settlementInterval: 'end',
            metric: 'commitment-fulfilment',
            scale: SCALE,
            limitAmount: null,
            goalAmount: null,
            goalPartnerCommitmentUuid: 'c',
        };
        const rules = { metrics: ['commitment-fulfilment'], intervals: ['month', 'end'] };
        expect(validateDraft(draft, rules)).toEqual([]);
        const bad = {
            ...draft,
            settlementInterval: 'month',
            scale: [{ threshold: 110, ratePercent: 3 }],
            goalAmount: 5,
            goalPartnerCommitmentUuid: null,
        };
        expect(validateDraft(bad, rules).sort()).toEqual([
            'COMMITMENT_REQUIRED',
            'FULFILMENT_SCALE_INVALID',
            'GOAL_NOT_APPLICABLE',
            'INTERVAL_NOT_ALLOWED',
        ]);
    });

    it('can be published for agreements only', () => {
        const entry = MECHANISM_TEMPLATE_CATALOG.find(t => t.key === 'rebate-fulfilment')!;
        const content = { ...entry, name: '', purpose: '' };
        expect(publishIssues(content, true)).toEqual([]);
        expect(publishIssues({ ...content, documentKinds: ['rebate-program'] }, true)).toContain(
            'METRIC_NOT_CALCULATED',
        );
    });
});
