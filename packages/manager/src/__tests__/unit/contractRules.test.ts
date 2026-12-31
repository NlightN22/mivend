import { RENEWAL_REFUSAL_MESSAGES, overMaximumMessage } from 'shared';
import { describe, expect, it } from 'vitest';
import {
    canRenew,
    changedFields,
    distinctValues,
    endAfterMonths,
    refusalCode,
    renewalProblem,
    renewalRefusal,
    statusVariant,
    termProblem,
    validTarget,
    type ContractValues,
} from '../../api/contractRules';

const values = (over: Partial<ContractValues> = {}): ContractValues => ({
    name: 'A',
    priceTypeId: 'p1',
    contractKind: 'k',
    paymentKind: 'cash',
    paymentDelayDays: 0,
    brandManufacturerId: null,
    validFrom: '2027-01-01',
    validTo: '2027-12-31',
    isActive: true,
    autoRenewal: false,
    renewalNoticeDays: null,
    equipmentValueMinor: null,
    equipmentWriteOffPercent: null,
    ...over,
});

describe('contract status and term rules', () => {
    it('maps every server status to a badge variant, unknown to neutral', () => {
        expect(statusVariant('expiring')).toBe('warning');
        expect(statusVariant('expired')).toBe('danger');
        expect(statusVariant('something-new')).toBe('neutral');
    });

    it('ends a 12 month renewal one day before the anniversary', () => {
        expect(endAfterMonths('2026-12-31', 12)).toBe('2027-12-31');
    });

    it('refuses like the server does', () => {
        const c = { isActive: true, validTo: '2027-12-31' };
        expect(renewalRefusal({ isActive: false, validTo: '2027-12-31' }, null, 12)).toBe(
            'terminated',
        );
        expect(renewalRefusal({ isActive: true, validTo: null }, null, 12)).toBe('no_term');
        expect(renewalRefusal(c, '2027-12-31', 12)).toBe('not_after_current');
        expect(renewalRefusal(c, '2029-01-02', 12)).toBe('over_maximum');
        expect(renewalRefusal(c, '2028-12-31', 12)).toBeNull();
        expect(canRenew({ isActive: true, validTo: null })).toBe(false);
    });

    it('reads the stable code from the server message', () => {
        expect(refusalCode('The renewal term exceeds the maximum of 12 months')).toBe(
            'over_maximum',
        );
        expect(refusalCode('A terminated contract cannot be renewed')).toBe('terminated');
        expect(refusalCode('boom')).toBeNull();
    });

    it('validates the term against the maximum', () => {
        expect(termProblem('', '2027-01-01', 12)).toBe('termRequired');
        expect(termProblem('2027-02-01', '2027-01-01', 12)).toBe('termOrder');
        expect(termProblem('2027-01-01', '2028-06-01', 12)).toBe('termTooLong');
        expect(termProblem('2027-01-01', '2027-12-31', 12)).toBeNull();
    });

    it('lists only really changed portal fields', () => {
        expect(changedFields(values(), values())).toEqual([]);
        expect(changedFields(values(), values({ name: 'B', isActive: false }))).toEqual([
            'name',
            'isActive',
        ]);
    });

    it('offers distinct non-empty values and checks targets', () => {
        expect(distinctValues([{ a: 'x' }, { a: 'x' }, { a: null }, { a: 'b' }], 'a')).toEqual([
            'b',
            'x',
        ]);
        expect(validTarget('10.50', 2)).toBe(true);
        expect(validTarget('10.505', 2)).toBe(false);
        expect(validTarget('0', 2)).toBe(false);
    });

    it('maps every real server refusal message to its code', () => {
        const messages: Record<string, string> = {
            ...RENEWAL_REFUSAL_MESSAGES,
            over_maximum: overMaximumMessage(12),
        };
        for (const [code, message] of Object.entries(messages)) {
            expect(refusalCode(message), code).toBe(code);
        }
    });
});

describe('renewal terms', () => {
    it('asks for whole notice days of one or more only with automatic renewal', () => {
        expect(renewalProblem(false, '')).toBeNull();
        expect(renewalProblem(true, '30')).toBeNull();
        for (const days of ['', '0', '1.5', 'x'])
            expect(renewalProblem(true, days)).toBe('noticeRequired');
    });

    it('counts a renewal change as a changed field', () => {
        expect(
            changedFields(values(), values({ autoRenewal: true, renewalNoticeDays: 30 })),
        ).toEqual(['autoRenewal', 'renewalNoticeDays']);
    });
});
