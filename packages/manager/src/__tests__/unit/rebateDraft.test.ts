import { describe, expect, it } from 'vitest';
import type { RebateAgreement } from '../../api/rebate';
import { draftFromAgreement, draftToInput, emptyDraft, toMinor } from '../../utils/rebateDraft';

describe('toMinor', () => {
    it('reads whole units with up to two decimals and a comma', () => {
        expect(toMinor('1000')).toBe(100_000);
        expect(toMinor('1 000,50')).toBe(100_050);
        expect(toMinor('0.07')).toBe(7);
    });

    it('reads a rate with up to four decimals but an amount only with two', () => {
        const form = { ...emptyDraft(), steps: [{ threshold: '0', rate: '1,2345' }] };
        expect(draftToInput(form, 'p1', 'RUB')?.scale[0].ratePercent).toBe(1.2345);
        const tooFine = { ...emptyDraft(), steps: [{ threshold: '0', rate: '1.23456' }] };
        expect(draftToInput(tooFine, 'p1', 'RUB')).toBeNull();
    });

    it('refuses what is not an amount', () => {
        for (const bad of ['', 'abc', '-5', '1.234', '1e3', '1,2,3'])
            expect(toMinor(bad)).toBeNull();
    });
});

describe('draftToInput', () => {
    const filled = () => ({
        ...emptyDraft(),
        templateUuid: 't1',
        periodFrom: '2027-01-01',
        periodTo: '2027-12-31',
        settlementInterval: 'quarter',
        metric: 'turnover',
        steps: [
            { threshold: '0', rate: '1' },
            { threshold: '1 000 000', rate: '2,5' },
        ],
    });

    it('sends minor units, the partner and the given currency, no goal link', () => {
        const input = draftToInput({ ...filled(), limit: '250000', goalAmount: '' }, 'p1', 'USD');
        expect(input).toMatchObject({
            partnerUuid: 'p1',
            currency: 'USD',
            limitAmount: 25_000_000,
            goalAmount: null,
            goalPartnerCommitmentUuid: null,
            scale: [
                { threshold: 0, ratePercent: 1 },
                { threshold: 100_000_000, ratePercent: 2.5 },
            ],
        });
    });

    it('returns null when a typed number cannot be read, never a guessed value', () => {
        const bad = { ...filled(), steps: [{ threshold: 'x', rate: '1' }] };
        expect(draftToInput(bad, 'p1', 'USD')).toBeNull();
        expect(draftToInput({ ...filled(), limit: '12abc' }, 'p1', 'USD')).toBeNull();
    });

    it('round-trips an agreement to a form and back', () => {
        const agreement = {
            uuid: 'a1',
            version: 3,
            templateUuid: 't1',
            periodFrom: '2027-01-01',
            periodTo: '2027-12-31',
            settlementInterval: 'year',
            metric: 'turnover',
            limitAmount: 5_000_00,
            goalAmount: null,
            belowFloorAllowed: false,
            fundingOwnPercent: null,
            fundingSupplierPercent: null,
            scale: [
                { threshold: 0, ratePercent: 1 },
                { threshold: 10_000_00, ratePercent: 2 },
            ],
        } as unknown as RebateAgreement;
        const form = draftFromAgreement(agreement);
        expect(form).toMatchObject({
            uuid: 'a1',
            expectedVersion: 3,
            limit: '5000',
            goalAmount: '',
        });
        expect(draftToInput(form, 'p1', 'RUB')).toMatchObject({
            uuid: 'a1',
            expectedVersion: 3,
            limitAmount: 5_000_00,
            scale: agreement.scale,
        });
    });
});
