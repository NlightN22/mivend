import { describe, expect, it } from 'vitest';

import { CONTRACT_FIELD_OWNERS, CONTRACT_PORTAL_COLUMNS } from '../../contract-ownership';
import {
    assertPriceTypeUnchanged,
    assertValidForCreate,
    resolveCreatePriceType,
    assertValidRenewal,
    assertValidValues,
    type ContractCreateInput,
} from '../../contract-edit-validation';
import { assertValidTerm, contractStatus } from '../../contract-term';
import { localIsoDay } from 'shared';

const base: ContractCreateInput = {
    counterpartyId: '1',
    name: 'Supply',
    organizationId: 'org-1',
    contractDate: '2026-01-10',
    validFrom: '2026-01-10',
    validTo: '2026-12-31',
    priceTypeId: 'pt-1',
    paymentKind: 'bank',
    contractType: 'type-1',
    contractKind: 'kind-1',
    settlementMode: 'by-orders',
    currency: 'RUB',
};

describe('CONTRACT_FIELD_OWNERS', () => {
    it('pins the portal-owned set', () => {
        expect([...CONTRACT_PORTAL_COLUMNS].sort()).toEqual(
            [
                'name',
                'organizationId',
                'currency',
                'priceTypeId',
                'contractKind',
                'paymentKind',
                'paymentDelayDays',
                'brandManufacturerId',
                'isActive',
                'contractDate',
                'validFrom',
                'validTo',
                'settlementMode',
                'autoRenewal',
                'renewalNoticeDays',
                'equipmentValueMinor',
                'equipmentWriteOffPercent',
            ].sort(),
        );
    });

    it('keeps credit fields with the ERP', () => {
        for (const key of [
            'creditLimit',
            'debtDaysLimit',
            'controlledIndividually',
            'effectiveCreditLimit',
            'isCustomerContract',
        ] as const) {
            expect(CONTRACT_FIELD_OWNERS[key]).toBe('erp');
        }
    });
});

describe('contractStatus', () => {
    const term = { isActive: true, validFrom: '2026-01-01', validTo: '2026-12-31' };
    it.each([
        ['2025-12-31', 'upcoming'],
        ['2026-01-01', 'active'],
        ['2026-11-30', 'active'],
        ['2026-12-01', 'expiring'],
        ['2026-12-31', 'expiring'],
        ['2027-01-01', 'expired'],
    ])('on %s is %s', (today, status) => {
        expect(contractStatus(term, today, 30)).toBe(status);
    });
    it('terminated beats the term, a missing term is unknown', () => {
        expect(contractStatus({ ...term, isActive: false }, '2026-06-01', 30)).toBe('terminated');
        expect(contractStatus({ ...term, validTo: null }, '2026-06-01', 30)).toBe('unknown-term');
    });
});

describe('assertValidTerm', () => {
    it('accepts exactly the maximum and refuses more, reversed or missing', () => {
        expect(() => assertValidTerm('2026-01-01', '2027-01-01', 12)).not.toThrow();
        expect(() => assertValidTerm('2026-01-01', '2027-01-02', 12)).toThrow(/maximum/);
        expect(() => assertValidTerm('2026-02-01', '2026-01-01', 12)).toThrow(/before/);
        expect(() => assertValidTerm('2026-01-01', null, 12)).toThrow(/required/);
    });
});

describe('assertValidForCreate', () => {
    it('accepts a full input and names each missing field', () => {
        expect(() => assertValidForCreate(base)).not.toThrow();
        expect(() => assertValidForCreate({ ...base, currency: ' ', validTo: '' })).toThrow(
            /currency, validTo|validTo, currency/,
        );
    });
    it('refuses a bad date, mode and delay', () => {
        expect(() => assertValidForCreate({ ...base, contractDate: '2026-02-30' })).toThrow(/date/);
        expect(() => assertValidForCreate({ ...base, settlementMode: 'x' })).toThrow(/settlement/);
        expect(() => assertValidForCreate({ ...base, paymentDelayDays: -1 })).toThrow(/delay/);
    });
});

describe('brand-dedicated contract type', () => {
    it('requires a manufacturer on create', () => {
        const brand = { ...base, contractType: 'ВыделенныйДоговорПоБренду' };
        expect(() => assertValidForCreate(brand)).toThrow(/brandManufacturerId/);
        expect(() => assertValidForCreate({ ...brand, brandManufacturerId: 'm-1' })).not.toThrow();
    });
});

describe('localIsoDay', () => {
    it('is the local calendar day around midnight, whatever the UTC date is', () => {
        expect(localIsoDay(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
        expect(localIsoDay(new Date(2027, 0, 1, 0, 5))).toBe('2027-01-01');
    });
});

describe('assertValidRenewal', () => {
    it('needs whole notice days of one or more with automatic renewal', () => {
        expect(() => assertValidRenewal(true, 30)).not.toThrow();
        for (const days of [null, 0, -1, 1.5]) {
            expect(() => assertValidRenewal(true, days)).toThrow(/notice period/);
        }
    });

    it('allows no notice period without renewal', () => {
        expect(() => assertValidRenewal(false, null)).not.toThrow();
        expect(() => assertValidRenewal(false, 5)).toThrow(/only to an automatic/);
        expect(() => assertValidValues({ autoRenewal: false, renewalNoticeDays: 5 })).toThrow();
    });
});

describe('contract price type', () => {
    it('create: defaults when absent, accepts the default, refuses another or no default', () => {
        expect(resolveCreatePriceType(undefined, 'pt-1')).toBe('pt-1');
        expect(resolveCreatePriceType('pt-1', 'pt-1')).toBe('pt-1');
        expect(() => resolveCreatePriceType('pt-9', 'pt-1')).toThrow(/NOT_EDITABLE/);
        expect(() => resolveCreatePriceType(undefined, null)).toThrow(/UNRESOLVED/);
    });

    it('update: unchanged or absent passes, a change is refused', () => {
        expect(() => assertPriceTypeUnchanged(undefined, 'pt-1')).not.toThrow();
        expect(() => assertPriceTypeUnchanged('pt-1', 'pt-1')).not.toThrow();
        expect(() => assertPriceTypeUnchanged('pt-9', 'pt-1')).toThrow(/NOT_EDITABLE/);
    });

    it('create validation no longer requires the price type', () => {
        expect(() => assertValidForCreate({ ...base, priceTypeId: null })).not.toThrow();
    });
});
