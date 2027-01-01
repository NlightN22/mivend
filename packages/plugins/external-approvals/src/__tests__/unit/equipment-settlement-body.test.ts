import { describe, expect, it } from 'vitest';

import { buildEquipmentSettlementBody } from '../../equipment-settlement/equipment-settlement-body';
import type {
    EquipmentSettlementBody,
    EquipmentSettlementFacts,
} from '../../equipment-settlement/equipment-settlement-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const carryOver = {
    equipmentDescription: 'Fridge',
    brandManufacturerId: 'm1',
    writeOffPercent: '10.00',
    termFrom: '2031-01-01',
    termTo: '2033-12-31',
    language: 'en' as const,
    uuid: '11111111-1111-4111-8111-111111111111',
    number: '1000000099',
};
const facts: EquipmentSettlementFacts = {
    actUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    actNumber: '1000000042',
    outcome: 'write_off',
    returnedEquipment: null,
    details: {
        annexNumber: '1000000007',
        currency: 'RUB',
        amountMinor: '250050',
        equipment: {
            valueMinor: '1250050',
            writtenOffMinor: '1000000',
            remainingMinor: '250050',
            termEnd: '2030-01-09',
        },
        carryOverCount: null,
        carryOver: null,
    },
    contractId: 7,
    contractRef: 'contract-erp-1',
    contractName: 'Contract 3',
    counterpartyId: 5,
    counterpartyRef: 'cp-erp-1',
    counterpartyName: 'Counterparty 1',
    partnerId: 2,
    partnerUuid: '22222222-2222-4222-8222-222222222222',
    partnerNumber: '77',
    partnerName: 'Partner 1',
    managerErpId: 'mgr-1',
    initiatorErpId: 'mgr-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
const build = (over: Partial<EquipmentSettlementFacts>): EquipmentSettlementBody | null =>
    buildEquipmentSettlementBody({ ...facts, ...over }, options);
const withDetails = (over: Record<string, unknown>): Partial<EquipmentSettlementFacts> => ({
    details: { ...facts.details, ...over },
});

describe('equipment settlement body', () => {
    it('is a valid equipment.settlement request keyed by the act', () => {
        const body = build({});
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body).toMatchObject({
            documentId: facts.actUuid,
            documentNumber: '1000000042',
            documentUrl: 'https://manager.example.com/contracts/7',
            currency: 'RUB',
            participants: { manager: { id: 'mgr-1' } },
        });
        expect(body?.equipmentSettlement).toMatchObject({
            amountMinor: 250050,
            annexNumber: '1000000007',
            outcome: 'write_off',
            equipment: { valueMinor: 1250050, writtenOffMinor: 1000000, remainingMinor: 250050 },
        });
        expect(body?.equipmentSettlement).not.toHaveProperty('carryOverCount');
        expect(body?.equipmentSettlement).not.toHaveProperty('nextAnnexNumber');
    });

    it('sends the count of earlier carry-overs and the next annex number for a carry-over', () => {
        const body = build({
            outcome: 'carry_over',
            ...withDetails({ carryOverCount: 2, carryOver }),
        });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body?.equipmentSettlement).toMatchObject({
            carryOverCount: 2,
            nextAnnexNumber: '1000000099',
        });
    });

    it('sends the returned equipment for a return only', () => {
        const body = build({ outcome: 'return', returnedEquipment: ' Fridge ' });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body?.equipmentSettlement.returnedEquipment).toBe('Fridge');
        expect(build({ outcome: 'return', returnedEquipment: ' ' })).toBeNull();
    });

    it('refuses to build what Work would refuse', () => {
        expect(build(withDetails({ amountMinor: '0' }))).toBeNull();
        expect(build(withDetails({ amountMinor: '1250051' }))).toBeNull();
        expect(build({ outcome: 'carry_over', ...withDetails({ carryOver }) })).toBeNull();
        expect(build({ outcome: 'carry_over', ...withDetails({ carryOverCount: 0 }) })).toBeNull();
        expect(build(withDetails({ currency: '' }))).toBeNull();
        expect(build({ actNumber: '42-01' })).toBeNull();
        expect(build({ initiatorErpId: '' })).toBeNull();
        expect(build({ outcome: 'forgive' })).toBeNull();
        expect(buildEquipmentSettlementBody(facts, { sourceId: 'mivend' })).toBeNull();
    });

    it('sends no participant without a client manager', () => {
        expect(build({ managerErpId: null })?.participants).toBeUndefined();
    });

    it('is refused by the request contract when a member goes with another outcome', () => {
        const body = build({});
        const part = { ...body?.equipmentSettlement, carryOverCount: 1 };
        expect(approvalBodyViolations({ ...body, equipmentSettlement: part }).join()).toMatch(
            /carryOverCount/,
        );
        const big = { ...body?.equipmentSettlement, amountMinor: 1250051 };
        expect(approvalBodyViolations({ ...body, equipmentSettlement: big }).join()).toMatch(
            /exceeds equipment.valueMinor/,
        );
        const foreign = { ...body?.equipmentSettlement, returnedEquipment: 'x' };
        expect(approvalBodyViolations({ ...body, equipmentSettlement: foreign }).join()).toMatch(
            /returnedEquipment/,
        );
    });
});
