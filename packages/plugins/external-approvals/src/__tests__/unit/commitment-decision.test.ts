import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import {
    buildCommitmentDecisionBody,
    buildCommitmentDecisionCloseBody,
    type CommitmentDecisionFacts,
} from '../../commitment-decision/commitment-decision-body';
import { actionTaskViolations } from '../../request-contract/request-contract';

const facts: CommitmentDecisionFacts = {
    commitmentId: 7,
    commitmentUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    commitmentNumber: '0000000007',
    kind: 'amount',
    target: '1000000.000',
    contractId: 3,
    counterpartyId: 9,
    contractUuid: '7f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    contractNumber: '0000000003',
    currency: 'RUB',
    partnerUuid: '8f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    counterpartyName: 'Customer 123',
    ownerErpId: 'manager-1',
    periodStart: '2026-01-01',
    periodEnd: '2026-12-31',
    ratio: '0.2500',
    consumed: '50000.000',
    planToDate: '200000.000',
    paceRequired: '4000.123456',
    paceActual: '100.5',
    unreachable: true,
    decisionResolution: null,
    decisionReason: null,
};
const input = {
    sourceId: 'mivend',
    managerPublicUrl: 'https://manager.example.com',
    businessKey: facts.commitmentUuid,
    revision: 1,
    facts,
};

describe('commitment decision body', () => {
    it('is accepted by the contract and links the decision page', () => {
        const body = buildCommitmentDecisionBody(input);
        expect(actionTaskViolations(body)).toEqual([]);
        expect(body?.commitmentDecision).toMatchObject({
            fulfilmentPercent: '25.00',
            requiredPace: '4000.12',
            unit: { ru: 'RUB', en: 'RUB' },
            decisionFormUrl: 'https://manager.example.com/contracts/3/commitments/7/decision',
        });
    });

    it('sends nothing without a manager, a ratio or an https public URL', () => {
        expect(
            buildCommitmentDecisionBody({ ...input, facts: { ...facts, ownerErpId: null } }),
        ).toBeNull();
        expect(
            buildCommitmentDecisionBody({ ...input, facts: { ...facts, ratio: null } }),
        ).toBeNull();
        expect(
            buildCommitmentDecisionBody({ ...input, managerPublicUrl: 'http://x.example.com' }),
        ).toBeNull();
    });

    it('keeps long names inside the contract bounds', () => {
        const body = buildCommitmentDecisionBody({
            ...input,
            facts: { ...facts, counterpartyName: 'N'.repeat(500) },
        });
        expect(actionTaskViolations(body)).toEqual([]);
    });

    it('closes with each resolution; kept without a reason breaks the contract', () => {
        const base = {
            sourceId: 'mivend',
            businessKey: facts.commitmentUuid,
            revision: 2,
            ownerErpId: 'manager-1',
        };
        for (const resolution of ['limits-zeroed', 'terminated']) {
            const body = buildCommitmentDecisionCloseBody({
                ...base,
                resolution: { resolution, reason: null },
            });
            expect(actionTaskViolations(body)).toEqual([]);
        }
        const kept = buildCommitmentDecisionCloseBody({
            ...base,
            resolution: { resolution: 'kept', reason: 'client pays upfront' },
        });
        expect(actionTaskViolations(kept)).toEqual([]);
        const bare = buildCommitmentDecisionCloseBody({
            ...base,
            resolution: { resolution: 'kept', reason: null },
        });
        expect(actionTaskViolations(bare)).not.toEqual([]);
        expect(actionTaskViolations(buildCommitmentDecisionCloseBody(base))).toEqual([]);
    });

    it('refuses a plan.review resolution for this kind', () => {
        const body = buildCommitmentDecisionCloseBody({
            sourceId: 'mivend',
            businessKey: 'k',
            revision: 2,
            ownerErpId: 'm',
            resolution: { resolution: 'revised', reason: null },
        });
        expect(actionTaskViolations(body)).not.toEqual([]);
    });
});

describe('Work 7.0.0 links (contract.commitment-decision)', () => {
    it('names the counterparty and the contract', () => {
        expectLinkKinds(buildCommitmentDecisionBody(input), ['counterparty', 'contract']);
    });
});
