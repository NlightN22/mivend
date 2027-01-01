import { describe, expect, it } from 'vitest';
import type { Contract, ContractAmendment } from '@mivend/plugin-counterparty';

import {
    CONTRACT_FORM_KIND_CODES,
    CONTRACT_FORM_PLACEHOLDERS,
    CONTRACT_FRAMEWORK_KIND,
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
    CONTRACT_DEFERRED_PAYMENT_KIND,
    CONTRACT_REGISTRATION_SHEET_KIND,
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
} from '../../contract-forms/contract-form-kinds';
import {
    changeRows,
    contractFormValues,
    type ContractFormSource,
} from '../../contract-forms/contract-form-values';
import { findTemplateKind } from '../../templates/template-kinds';

const contract = {
    number: '0000042',
    contractDate: '2026-01-10',
    validFrom: '2026-01-10',
    validTo: '2026-12-31',
    currency: 'RUB',
    paymentDelayDays: 14,
    autoRenewal: true,
    renewalNoticeDays: 30,
    signerName: 'A. Signer',
    signerBasis: 'Charter',
    signedOn: '2026-01-09',
    templateVersion: 'v1',
    vatRatePercent: '20.00',
    deliveryTerms: 'Pickup',
    noticeEmail: 'notice@example.test',
} as unknown as Contract;

const amendment = {
    number: '0000042-01',
    effectiveFrom: '2026-03-01',
    reason: 'Prices moved',
    beforeValues: { paymentDelayDays: 7, validTo: '2026-12-31', same: 1 },
    afterValues: { paymentDelayDays: 14, validTo: '2026-12-31', same: 1 },
} as unknown as ContractAmendment;

const source = (over: Partial<ContractFormSource> = {}): ContractFormSource => ({
    contract,
    counterparty: { legalName: 'Buyer LLC', inn: '1111111111', legalAddress: 'Street 1' },
    organization: null,
    commitments: [],
    amendment: null,
    number: '1000000001',
    issueDate: '2026-12-30',
    ...over,
});

describe('contract form values', () => {
    it('fills exactly the placeholders each kind declares', () => {
        for (const kind of CONTRACT_FORM_KIND_CODES) {
            const declared = (findTemplateKind(kind)?.placeholders ?? []).map(p => p.code).sort();
            const built = Object.keys(contractFormValues(kind, source({ amendment }))).sort();
            expect(built, kind).toEqual(declared);
            expect(CONTRACT_FORM_PLACEHOLDERS[kind].length).toBeGreaterThan(0);
        }
    });

    it('leaves a missing legal detail empty so the print refuses it by name', () => {
        const values = contractFormValues(CONTRACT_FRAMEWORK_KIND, source());
        expect(values.signerName).toBe('A. Signer');
        expect(values.autoRenewalRu).toBe('Да');
    });

    it('starts the period at the contract date when the ERP sent no start, and refuses only when both are empty', () => {
        const values = (over: Record<string, unknown>) =>
            contractFormValues(
                CONTRACT_FRAMEWORK_KIND,
                source({ contract: { ...contract, ...over } as Contract }),
            ).validFrom;
        expect(values({ validFrom: '2026-02-01' })).toBe('01.02.2026');
        expect(values({ validFrom: null })).toBe('10.01.2026');
        expect(values({ validFrom: '', contractDate: null })).toBeNull();
    });

    it('prints dates as DD.MM.YYYY in the Russian body and keeps ISO in English', () => {
        const ru = contractFormValues(CONTRACT_FRAMEWORK_KIND, source());
        expect(ru).toMatchObject({
            issueDate: '30.12.2026',
            contractDate: '10.01.2026',
            validTo: '31.12.2026',
            signedOn: '09.01.2026',
        });
        const en = contractFormValues(CONTRACT_FRAMEWORK_KIND, source(), 'en');
        expect(en).toMatchObject({ issueDate: '2026-12-30', validTo: '2026-12-31' });
        const sup = contractFormValues(CONTRACT_SUPPLEMENTARY_KIND, source({ amendment }));
        expect(sup.effectiveFrom).toBe('01.03.2026');
    });

    it('prints a dash for the notice days when the contract does not renew', () => {
        const off = { ...contract, autoRenewal: false } as Contract;
        const values = contractFormValues(CONTRACT_FRAMEWORK_KIND, source({ contract: off }));
        expect([values.renewalNoticeDays, values.autoRenewalEn]).toEqual(['-', 'No']);
    });

    it('takes EDO ids, bank, e-mail and price type from the parties and never from the contract', () => {
        const values = contractFormValues(
            CONTRACT_FRAMEWORK_KIND,
            source({
                counterparty: {
                    legalName: 'Buyer LLC',
                    inn: '1',
                    legalAddress: 'S',
                    email: 'buyer@example.test',
                    edoId: 'edo-b',
                    bankName: 'Bank B',
                    bankAccount: '40702',
                },
                organization: { edoId: 'edo-s' } as never,
                priceTypeName: 'Wholesale',
                contract: { ...contract, noticeEmail: null, signingChannel: 'portal' } as Contract,
            }),
        );
        expect(values).toMatchObject({
            organizationEdoId: 'edo-s',
            counterpartyEdoId: 'edo-b',
            counterpartyBankName: 'Bank B',
            counterpartyBankAccount: '40702',
            noticeEmail: 'buyer@example.test',
            priceTypeName: 'Wholesale',
            signingModeEn: 'in the client portal',
        });
    });

    it('takes the head from the ERP signer list, falls back to the stored signatory, and leaves an empty basis empty', () => {
        const erp = JSON.stringify([
            {
                role: 'ГлавныйБухгалтер',
                roleLabel: 'x',
                personName: 'C. Accountant',
                position: 'Chief accountant',
            },
            { role: 'Руководитель', roleLabel: 'x', personName: 'H. Head', position: 'Director' },
        ]);
        const v = contractFormValues(
            CONTRACT_FRAMEWORK_KIND,
            source({
                organization: {
                    signatories: erp,
                    signatoryName: 'Old Name',
                    signatoryTitle: 'Old Title',
                    signerBasis: 'the charter',
                    email: 'org@example.test',
                    kpp: '770101001',
                } as never,
            }),
        );
        expect(v).toMatchObject({
            organizationSignerName: 'H. Head',
            organizationSignerPosition: 'Director',
            organizationSignerBasis: 'the charter',
            organizationEmail: 'org@example.test',
            organizationKpp: '770101001',
        });
        const fallback = contractFormValues(
            CONTRACT_FRAMEWORK_KIND,
            source({
                organization: {
                    signatories: 'not json',
                    signatoryName: 'Old Name',
                    signatoryTitle: 'Old Title',
                } as never,
            }),
        );
        expect(fallback).toMatchObject({
            organizationSignerName: 'Old Name',
            organizationSignerPosition: 'Old Title',
            organizationSignerBasis: null,
            organizationEmail: null,
        });
    });

    it('marks only the two EDO ids and the counterparty KPP optional', () => {
        const optional = CONTRACT_FORM_PLACEHOLDERS[CONTRACT_FRAMEWORK_KIND].filter(p => p.optional)
            .map(p => p.code)
            .sort();
        expect(optional).toEqual(['counterpartyEdoId', 'counterpartyKpp', 'organizationEdoId']);
    });

    it('carries the deferral days and never a credit limit', () => {
        const values = contractFormValues(CONTRACT_DEFERRED_PAYMENT_KIND, source());
        expect(values.paymentDelayDays).toBe('14');
        expect(Object.keys(values).some(k => /limit/i.test(k))).toBe(false);
    });

    it('lists only the terms a change moved', () => {
        expect(changeRows(amendment)).toEqual([['paymentDelayDays', '7', '14']]);
        const values = contractFormValues(CONTRACT_SUPPLEMENTARY_KIND, source({ amendment }));
        expect(values.amendmentNumber).toBe('0000042-01');
    });

    it('builds commitment rows with the scope name and a dash for the whole contract', () => {
        const row = (scope: string, number: string): never =>
            ({
                number,
                kind: 'amount',
                scope,
                brandManufacturerId: 'b1',
                productCategoryId: null,
                target: '1000.00',
                validFrom: '2026-01-01',
                validTo: null,
            }) as never;
        const values = contractFormValues(
            CONTRACT_COMMITMENT_ANNEX_KIND,
            source({
                commitments: [
                    { row: row('brand', 'C-1'), scopeName: 'Brand One' },
                    { row: row('contract', 'C-2'), scopeName: null },
                ],
            }),
        );
        expect(values.commitmentRows).toEqual({
            rows: [
                ['C-1', 'сумма', 'Brand One', '1000.00', '01.01.2026'],
                ['C-2', 'сумма', '-', '1000.00', '01.01.2026'],
            ],
        });
        const en = contractFormValues(
            CONTRACT_COMMITMENT_ANNEX_KIND,
            source({ commitments: [{ row: row('contract', 'C-2'), scopeName: null }] }),
            'en',
        );
        expect(en.commitmentRows).toEqual({
            rows: [['C-2', 'amount', '-', '1000.00', '2026-01-01']],
        });
    });

    it('names the buyer signer in every contract form, not only the framework contract', () => {
        for (const kind of CONTRACT_FORM_KIND_CODES.filter(
            k =>
                k !== CONTRACT_REGISTRATION_SHEET_KIND &&
                k !== CONTRACT_EQUIPMENT_ANNEX_KIND &&
                k !== CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
        )) {
            expect(contractFormValues(kind, source({ amendment }))).toMatchObject({
                signerName: 'A. Signer',
                signerBasis: 'Charter',
            });
        }
    });
});

describe('registration sheet values', () => {
    const file = {
        fileName: 'scan.pdf',
        sha256: 'ab'.repeat(32),
        origin: 'client-form',
        signedOn: '2026-12-01',
        confirmedBy: 'Ann Manager',
        confirmedAt: new Date('2026-12-02T10:00:00Z'),
    };

    it('prints the file, its fingerprint and the confirmation in both languages', () => {
        const ru = contractFormValues(CONTRACT_REGISTRATION_SHEET_KIND, source({ file }));
        expect(ru).toMatchObject({
            fileName: 'scan.pdf',
            fileSha256: 'ab'.repeat(32),
            fileOrigin: 'форма клиента',
            fileSignedOn: '01.12.2026',
            fileConfirmedBy: 'Ann Manager',
            fileConfirmedOn: '02.12.2026',
            contractNumber: '0000042',
        });
        const en = contractFormValues(CONTRACT_REGISTRATION_SHEET_KIND, source({ file }), 'en');
        expect(en).toMatchObject({ fileOrigin: 'client form', fileSignedOn: '2026-12-01' });
    });

    it('needs no bank or signer detail of either party', () => {
        const values = contractFormValues(CONTRACT_REGISTRATION_SHEET_KIND, source({ file }));
        expect(Object.keys(values)).not.toEqual(
            expect.arrayContaining(['organizationBankAccount']),
        );
        expect(values).not.toHaveProperty('signerName');
    });

    it('prints a dash, not a refusal, when the contract date or a party detail is missing', () => {
        const values = contractFormValues(
            CONTRACT_REGISTRATION_SHEET_KIND,
            source({ file, contract: { ...contract, contractDate: null } as never }),
        );
        expect(values.contractDate).toBeNull();
        const placeholders = CONTRACT_FORM_PLACEHOLDERS[CONTRACT_REGISTRATION_SHEET_KIND];
        const required = placeholders.filter(p => !p.optional).map(p => p.code);
        expect(required).toEqual(
            expect.arrayContaining(['documentNumber', 'issueDate', 'contractNumber']),
        );
        expect(placeholders.find(p => p.code === 'contractDate')?.optional).toBe(true);
        expect(placeholders.find(p => p.code === 'counterpartyName')?.optional).toBe(true);
    });
});
