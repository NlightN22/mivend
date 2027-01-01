import { describe, expect, it } from 'vitest';

import { buildEquipmentShortfallBody } from '../../equipment-shortfall/equipment-shortfall-body';
import type { EquipmentShortfallFacts } from '../../equipment-shortfall/equipment-shortfall-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: EquipmentShortfallFacts = {
    contractUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    contractNumber: '1000000042',
    contractId: 7,
    currency: 'RUB',
    brandName: 'Brand A',
    valueMinor: '1000000',
    writeOffPercent: '5.00',
    writtenOffMinor: '250000',
    periodStart: '2026-01-01',
    periodEnd: '2026-12-31',
    partnerName: 'Partner 1',
    managerErpId: 'mgr-1',
    initiatorErpId: 'mgr-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

describe('equipment shortfall body', () => {
    it('is a valid commitment.non-fulfilment request without a schema change', () => {
        const body = buildEquipmentShortfallBody(facts, options);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body?.documentId).toBe(facts.contractUuid);
        expect(body?.participants?.manager.id).toBe('mgr-1');
    });

    it('states the target in goalText and value against written off in the result', () => {
        const part = buildEquipmentShortfallBody(facts, options)?.commitmentNonFulfilment;
        expect(part?.commitments[0].goalText).toContain('10000.00 RUB');
        expect(part?.commitments[0].goalText).toContain('5.00%');
        expect(part?.commitments[0].goalText).toContain('Brand A');
        expect(part?.results[0]).toMatchObject({
            planned: 1000000,
            actual: 250000,
            ratio: 0.25,
            state: 'partial',
        });
    });

    it('sends no participant without a manager and nothing without a digit number, initiator or link', () => {
        expect(
            buildEquipmentShortfallBody({ ...facts, managerErpId: null }, options)?.participants,
        ).toBeUndefined();
        expect(
            buildEquipmentShortfallBody({ ...facts, contractNumber: 'A-1' }, options),
        ).toBeNull();
        expect(buildEquipmentShortfallBody({ ...facts, initiatorErpId: '' }, options)).toBeNull();
        expect(buildEquipmentShortfallBody(facts, { sourceId: 'mivend' })).toBeNull();
    });
});
