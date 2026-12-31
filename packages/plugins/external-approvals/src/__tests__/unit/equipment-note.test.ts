import { describe, expect, it } from 'vitest';
import type { EquipmentBlock } from '@mivend/plugin-counterparty';

import { equipmentNote } from '../../equipment/equipment-note';
import { buildContractLimitBody } from '../../contract-limit/contract-limit-body';
import { buildPartnerCreditBody } from '../../partner-credit/partner-credit-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const block: EquipmentBlock = {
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
};
const GOOD = 'The partner buys more every month and pays on time without delays';
const options = { sourceId: 'mivend' };

describe('equipment note in the credit approvals', () => {
    it('is bilingual, separate from goods limits and states every figure', () => {
        const note = equipmentNote([block]);
        expect(note).toContain('ОБОРУДОВАНИЕ, отдельно от товарных лимитов');
        expect(note).toContain('EQUIPMENT, apart from the goods limits');
        expect(note).toContain('value 10000.00 RUB');
        expect(note).toContain('remaining 7500.00 RUB');
        expect(note).toContain('shortfall 7500.00 RUB');
        expect(
            equipmentNote([{ ...block, state: 'UNAVAILABLE', writtenOffMinor: null }]),
        ).toContain('brand turnover unavailable');
        expect(equipmentNote([])).toBe('');
    });

    it('leads the justification of a partner and a contract limit request and keeps the body valid', () => {
        const note = equipmentNote([block]);
        const partner = buildPartnerCreditBody(
            {
                requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
                number: '1000000013',
                version: 1,
                partnerUuid: '0a1b2c3d-1d2a-4c3b-9e8f-6f1c2b9e4e5f',
                partnerNumber: '7',
                partnerName: 'Partner 7',
                currency: 'RUB',
                currentAmount: '5000.00',
                requestedAmount: '6000.00',
                currentTermDays: 60,
                requestedTermDays: 90,
                counterparties: [],
                counterpartiesTotal: 0,
                justification: GOOD,
                equipmentNote: note,
                initiatorErpId: 'staff-1',
            },
            options,
        );
        expect(partner.partnerCreditChange.justification.startsWith(note)).toBe(true);
        expect(partner.partnerCreditChange.justification.endsWith(GOOD)).toBe(true);
        expect(approvalBodyViolations(partner)).toEqual([]);
        expect(partner.partnerCreditChange.creditLimit).toEqual({
            current: '5000.00',
            requested: '6000.00',
        });
    });

    it('leaves the justification alone without equipment', () => {
        expect(
            buildContractLimitBody(
                {
                    requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
                    number: '1',
                    version: 1,
                    counterpartyId: 1,
                    counterpartyErpId: 'cp-1',
                    counterpartyName: 'C',
                    currency: 'RUB',
                    lines: [],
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
                    justification: ` ${GOOD} `,
                    initiatorErpId: 's',
                    managerErpId: null,
                },
                options,
            ).contractCreditChange.justification,
        ).toBe(GOOD);
    });
});
