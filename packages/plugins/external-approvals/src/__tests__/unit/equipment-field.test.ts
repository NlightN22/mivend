import { describe, expect, it } from 'vitest';
import type { EquipmentBlock } from '@mivend/plugin-counterparty';

import { buildContractLimitBody } from '../../contract-limit/contract-limit-body';
import { equipmentField, equipmentForContractLines } from '../../equipment/equipment-field';
import { buildPartnerCreditBody } from '../../partner-credit/partner-credit-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const block = (over: Partial<EquipmentBlock> = {}): EquipmentBlock => ({
    contractId: '5',
    contractNumber: '100',
    counterpartyId: '9',
    currency: 'RUB',
    brandManufacturerId: 'brand-1',
    valueMinor: '1000000',
    writeOffPercent: '10.00',
    validFrom: '2020-01-01',
    validTo: '2021-01-01',
    state: 'OK',
    turnoverMinor: '2500000',
    writtenOffMinor: '250000',
    remainingMinor: '750000',
    termEnded: true,
    shortfallMinor: '750000',
    ...over,
});
const GOOD = 'The partner buys more every month and pays on time without delays';
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
const partnerFacts = {
    requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    number: '1000000013',
    version: 1,
    partnerUuid: '7f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    partnerNumber: '7',
    partnerName: 'Partner 7',
    currency: 'RUB',
    currentAmount: '5000',
    requestedAmount: '6000',
    currentTermDays: 60,
    requestedTermDays: 90,
    counterparties: [],
    counterpartiesTotal: 0,
    justification: GOOD,
    initiatorErpId: 'staff-1',
};
const limitFacts = {
    requestUuid: partnerFacts.requestUuid,
    number: '1',
    version: 1,
    counterpartyId: 1,
    counterpartyErpId: 'cp-1',
    counterpartyName: 'C',
    currency: 'RUB',
    lines: [
        {
            level: 'counterparty' as const,
            subjectId: 'cp-1',
            name: 'C',
            currentLimit: 1,
            requestedLimit: 2,
            currentDebtDays: 1,
            requestedDebtDays: 2,
        },
        {
            level: 'contract' as const,
            contractId: 5,
            subjectId: 'cp-1',
            name: 'C',
            currentLimit: 1,
            requestedLimit: 2,
            currentDebtDays: 1,
            requestedDebtDays: 2,
        },
    ],
    quality: {
        currentDebt: 0,
        overdueAmount: 0,
        overdueCount: 0,
        oldestOverdueDays: 0,
        turnover12m: 0,
        averageCheck: 0,
        onTimePaymentShare: null,
        averagePaymentDelayDays: null,
    },
    justification: GOOD,
    initiatorErpId: 's',
    managerErpId: null,
};

describe('equipmentField', () => {
    it('maps one readable block', () => {
        expect(equipmentField([block()], 'RUB')).toEqual({
            currency: 'RUB',
            valueMinor: 1000000,
            writtenOffMinor: 250000,
            remainingMinor: 750000,
            shortfallMinor: 750000,
            termEnd: '2021-01-01',
        });
    });

    it('leaves the field out when the block currency differs from the request currency', () => {
        expect(equipmentField([block()], 'USD')).toBeUndefined();
    });

    it('sums blocks of one currency and takes the latest term end', () => {
        const other = block({
            valueMinor: '500',
            writtenOffMinor: '5',
            remainingMinor: '495',
            shortfallMinor: null,
            validTo: '2023-05-01',
        });
        expect(equipmentField([block(), other], 'RUB')).toEqual({
            currency: 'RUB',
            valueMinor: 1000500,
            writtenOffMinor: 250005,
            remainingMinor: 750495,
            shortfallMinor: 750000,
            termEnd: '2023-05-01',
        });
    });

    it('is omitted for mixed currencies', () => {
        expect(equipmentField([block(), block({ currency: 'USD' })], 'RUB')).toBeUndefined();
    });

    it('skips unavailable blocks and is omitted when none is readable', () => {
        const down = block({
            state: 'UNAVAILABLE',
            writtenOffMinor: null,
            remainingMinor: null,
            shortfallMinor: null,
        });
        expect(equipmentField([down], 'RUB')).toBeUndefined();
        expect(equipmentField([], 'RUB')).toBeUndefined();
        expect(equipmentField([down, block({ currency: 'USD' })], 'USD')).toMatchObject({
            currency: 'USD',
        });
    });

    it('omits null members and a sum above the bound', () => {
        expect(
            equipmentField([block({ currency: null, shortfallMinor: null, validTo: null })], 'RUB'),
        ).toEqual({
            valueMinor: 1000000,
            writtenOffMinor: 250000,
            remainingMinor: 750000,
        });
        expect(
            equipmentField([block({ valueMinor: '1000000000000001' })], 'RUB'),
        ).not.toHaveProperty('valueMinor');
    });

    it('picks the block of the one contract a limit request changes', () => {
        const a = block({ contractId: '5' });
        const b = block({ contractId: '6' });
        const line = (id: number): { level: string; contractId: number } => ({
            level: 'contract',
            contractId: id,
        });
        expect(equipmentForContractLines([a, b], [{ level: 'counterparty' }, line(6)])).toEqual([
            b,
        ]);
        expect(equipmentForContractLines([a, b], [line(5), line(6)])).toEqual([]);
        expect(equipmentForContractLines([a, b], [line(7)])).toEqual([]);
    });
});

describe('equipment in the request bodies', () => {
    it('partner.credit-change carries the field and the schema accepts it', () => {
        const body = buildPartnerCreditBody(
            { ...partnerFacts, equipment: equipmentField([block()], 'RUB') },
            options,
        );
        expect(body.partnerCreditChange.equipment).toMatchObject({
            currency: 'RUB',
            valueMinor: 1000000,
        });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(
            buildPartnerCreditBody(partnerFacts, options).partnerCreditChange,
        ).not.toHaveProperty('equipment');
    });

    it('contract.credit-change carries the field and the schema accepts it', () => {
        const body = buildContractLimitBody(
            { ...limitFacts, equipment: equipmentField([block()], 'RUB') },
            options,
        );
        expect(body.contractCreditChange.equipment).toMatchObject({ termEnd: '2021-01-01' });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(buildContractLimitBody(limitFacts, options).contractCreditChange).not.toHaveProperty(
            'equipment',
        );
    });

    it.each([
        ['negative', { valueMinor: -1 }],
        ['above 1e15', { remainingMinor: 1000000000000001 }],
        ['fraction', { writtenOffMinor: 1.5 }],
        ['bad currency', { currency: 'rub' }],
        ['bad date', { termEnd: '2021/01/01' }],
        ['unknown member', { other: 1 }],
    ])('the schema refuses %s in both kinds', (_name, equipment) => {
        const partner = buildPartnerCreditBody(partnerFacts, options);
        partner.partnerCreditChange.equipment = equipment as never;
        expect(approvalBodyViolations(partner)).not.toEqual([]);
        const limit = buildContractLimitBody(limitFacts, options);
        limit.contractCreditChange.equipment = equipment as never;
        expect(approvalBodyViolations(limit)).not.toEqual([]);
    });
});
