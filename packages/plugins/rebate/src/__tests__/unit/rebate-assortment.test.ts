import { describe, expect, it, vi } from 'vitest';

import {
    assortmentIssues,
    assortmentProgress,
    termsFor,
    type AssortmentDraft,
    type AssortmentItem,
    type AssortmentTerms,
} from '../../rebate-assortment';
import type { RebateFactPort } from '../../rebate-fact-source';
import { currentWindow, measureRebate, type RebateMeasure } from '../../rebate-measure';
import { periodOf } from '../../rebate-periods';
import type { FieldRule } from '../../templates/mechanism-template.types';

const item = (erpId: string): AssortmentItem => ({ kind: 'product', erpId, name: erpId });
const terms = (target: number, count = 3): AssortmentTerms => ({
    target,
    items: Array.from({ length: count }, (_, i) => item(`i${i}`)),
});
const draft = (patch: Partial<AssortmentDraft> = {}): AssortmentDraft => ({
    metric: 'assortment',
    scale: [{ threshold: 0, ratePercent: 3 }],
    assortment: terms(2),
    goalAmount: null,
    goalPartnerCommitmentUuid: null,
    ...patch,
});

describe('assortmentIssues', () => {
    it.each([
        ['a sound document', {}, []],
        ['no list', { assortment: null }, ['ASSORTMENT_REQUIRED']],
        ['a list on turnover', { metric: 'turnover' }, ['ASSORTMENT_NOT_APPLICABLE']],
        ['target above the list', { assortment: terms(4) }, ['ASSORTMENT_TARGET_INVALID']],
        ['target zero', { assortment: terms(0) }, ['ASSORTMENT_TARGET_INVALID']],
        ['31 items', { assortment: terms(1, 31) }, ['ASSORTMENT_ITEMS_INVALID']],
        [
            'a repeated item',
            { assortment: { target: 1, items: [item('a'), item('a')] } },
            ['ASSORTMENT_ITEMS_INVALID'],
        ],
        ['a money goal', { goalAmount: 100 }, ['GOAL_NOT_APPLICABLE']],
        [
            'a turnover threshold',
            { scale: [{ threshold: 5, ratePercent: 3 }] },
            ['ASSORTMENT_SCALE_INVALID'],
        ],
    ])('judges %s', (_name, patch, expected) => {
        expect(assortmentIssues(draft(patch as Partial<AssortmentDraft>))).toEqual(expected);
    });

    it('drops the template rules about a money goal only for an assortment', () => {
        const rules = [{ field: 'goalAmount' }, { field: 'ratePercent' }] as FieldRule[];
        expect(termsFor('assortment', rules).map(r => r.field)).toEqual(['ratePercent']);
        expect(termsFor('turnover', rules)).toEqual(rules);
    });
});

describe('measureRebate', () => {
    const facts = (bought: boolean[] | null): RebateFactPort =>
        ({
            turnover: vi.fn(async () => ({ amount: 1000, dataDate: new Date() })),
            boughtItems: vi.fn(async () => bought),
        }) as unknown as RebateFactPort;
    const document = {
        partnerUuid: 'p',
        currency: 'RUB',
        metric: 'assortment',
        scale: [{ threshold: 0, ratePercent: 3 }],
        assortment: terms(2),
    };
    const owner = { kind: 'agreement' as const, uuid: 'a' };
    const measure = (bought: boolean[] | null): Promise<RebateMeasure | null> =>
        measureRebate(facts(bought), {} as never, document, 'a', 'b', owner);

    it('pays the scale only when the target is met and names what is missing', async () => {
        expect((await measure([true, true, false]))?.scale).toEqual(document.scale);
        const unmet = await measure([true, false, false]);
        expect(unmet?.scale).toEqual([]);
        expect(unmet?.assortment).toMatchObject({ bought: 1, target: 2, total: 3, met: false });
        expect(unmet?.assortment?.missing.map(i => i.erpId)).toEqual(['i1', 'i2']);
    });

    it('is unknown when the items cannot be read, never unmet', async () => {
        expect(await measure(null)).toBeNull();
        expect(assortmentProgress(terms(1, 1), [true]).met).toBe(true);
    });
});

describe('the interval an assortment is judged in', () => {
    const agreement = {
        periodFrom: '2027-01-15',
        periodTo: '2027-12-31',
        settlementInterval: 'quarter',
        assortment: terms(1),
    };

    it('counts from the start of the agreement and cuts at its end', () => {
        expect(periodOf('2027-01-15', '2027-12-31', 'quarter', '2027-04-14')).toEqual({
            from: '2027-01-15',
            to: '2027-04-14',
        });
        expect(periodOf('2027-01-15', '2027-12-31', 'quarter', '2027-12-31').to).toBe('2027-12-31');
    });

    it('is the interval of today, or the whole span for a turnover scale', () => {
        expect(currentWindow(agreement, '2027-12-31', '2027-05-01')).toEqual({
            from: '2027-04-15',
            to: '2027-07-14',
        });
        expect(currentWindow({ ...agreement, assortment: null }, '2027-05-01')).toEqual({
            from: '2027-01-15',
            to: '2027-05-01',
        });
    });
});
