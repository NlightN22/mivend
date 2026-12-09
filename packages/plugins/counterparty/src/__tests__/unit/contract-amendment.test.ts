import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildAmendmentDiff, normalizeReason } from '../../contract-amendment';
import { ContractAmendmentService } from '../../contract-amendment.service';
import { RenewalRefusedError, renewalTerm } from '../../contract-term';

describe('buildAmendmentDiff', () => {
    it('keeps exactly the changed keys and treats undefined as null', () => {
        const diff = buildAmendmentDiff(
            { name: 'A', paymentDelayDays: null, validTo: '2026-12-31', isActive: true },
            { name: 'B', paymentDelayDays: undefined, validTo: '2027-12-31', isActive: true },
            ['name', 'paymentDelayDays', 'validTo', 'isActive'],
        );
        expect(diff).toEqual({
            beforeValues: { name: 'A', validTo: '2026-12-31' },
            afterValues: { name: 'B', validTo: '2027-12-31' },
        });
    });

    it('is null when nothing changed and ignores keys outside the list', () => {
        expect(buildAmendmentDiff({ a: 1, b: 2 }, { a: 1, b: 3 }, ['a'])).toBeNull();
    });
});

describe('normalizeReason', () => {
    it('requires a reason for terms-change and other, not for extension', () => {
        expect(() => normalizeReason('terms-change', '  ')).toThrow(/reason is required/);
        expect(() => normalizeReason('other', null)).toThrow(/reason is required/);
        expect(normalizeReason('extension', undefined)).toBeNull();
        expect(normalizeReason('other', ' why ')).toBe('why');
    });
});

describe('renewalTerm', () => {
    it('starts the day after the old end and ends one day before the anniversary', () => {
        expect(renewalTerm('2026-12-31', { termMonths: 12 }, 12)).toEqual({
            effectiveFrom: '2027-01-01',
            validTo: '2027-12-31',
        });
    });

    it('handles a month end, a leap day and an expired contract alike', () => {
        expect(renewalTerm('2026-02-28', { termMonths: 12 }, 12).validTo).toBe('2027-02-28');
        expect(renewalTerm('2027-02-28', { termMonths: 12 }, 12).validTo).toBe('2028-02-29');
        expect(renewalTerm('2027-01-31', { termMonths: 1 }, 12).validTo).toBe('2027-02-28');
        expect(renewalTerm('2020-06-30', { termMonths: 3 }, 12)).toEqual({
            effectiveFrom: '2020-07-01',
            validTo: '2020-09-30',
        });
    });

    it('takes an explicit date and refuses an end not after the current one', () => {
        expect(renewalTerm('2026-12-31', { validTo: '2027-06-30' }, 12).validTo).toBe('2027-06-30');
        expect(() => renewalTerm('2026-12-31', { validTo: '2026-12-31' }, 12)).toThrow(
            expect.objectContaining({ code: 'not_after_current' }),
        );
    });

    it('measures the maximum from the new start, not from validFrom', () => {
        expect(() => renewalTerm('2026-12-31', { termMonths: 13 }, 12)).toThrow(
            expect.objectContaining({ code: 'over_maximum' }),
        );
        expect(() => renewalTerm('2026-12-31', { termMonths: 13 }, 12)).toThrow(
            RenewalRefusedError,
        );
        expect(renewalTerm('2026-12-31', { termMonths: 13 }, 24).validTo).toBe('2028-01-31');
    });

    it('needs exactly one of months and date, whole months of at least one', () => {
        expect(() => renewalTerm('2026-12-31', {}, 12)).toThrow(/either/);
        expect(() =>
            renewalTerm('2026-12-31', { termMonths: 1, validTo: '2027-01-31' }, 12),
        ).toThrow(/either/);
        expect(() => renewalTerm('2026-12-31', { termMonths: 1.5 }, 12)).toThrow(/whole number/);
        expect(() => renewalTerm('2026-12-31', { validTo: '2027-02-30' }, 12)).toThrow(
            /valid date/,
        );
    });
});

describe('amendments are append-only', () => {
    it('the service exposes insert and read only', () => {
        const methods = Object.getOwnPropertyNames(ContractAmendmentService.prototype).filter(
            n => n !== 'constructor',
        );
        expect(methods.sort()).toEqual(['administratorId', 'append', 'listForContract']);
    });

    it('no source file updates or deletes amendment rows', () => {
        const dir = resolve(__dirname, '../..');
        const offenders = readdirSync(dir)
            .filter(f => f.endsWith('.ts'))
            .filter(f => {
                const text = readFileSync(resolve(dir, f), 'utf8');
                return (
                    /contract_amendment/.test(text) &&
                    /(UPDATE|DELETE)\s+(FROM\s+)?"?contract_amendment/i.test(text)
                );
            });
        expect(offenders).toEqual([]);
    });
});
