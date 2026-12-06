import { describe, expect, it } from 'vitest';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import { buildSliceSetBody, type SliceSetFacts } from '../../slice-set/slice-set-body';

const facts: SliceSetFacts = {
    approvalRequestId: 1,
    requestNumber: '0010000003',
    revision: 2,
    setUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    setCode: 'focus-brands',
    setName: 'Focus brands',
    dimension: 'brand',
    activeMemberCount: 4,
    activeRuleCount: 0,
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

describe('slice-set.approval body', () => {
    it('carries the revision, the counts and the set card link, and passes the contract', () => {
        const body = buildSliceSetBody(facts, options);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body).toMatchObject({
            approvalType: 'slice-set.approval',
            documentId: facts.setUuid,
            documentVersion: 2,
            documentNumber: '0010000003',
            initiator: { system: 'erp', id: 'staff-1' },
            sliceSet: { code: 'focus-brands', activeMemberCount: 4 },
        });
    });

    it('omits the links when no https manager URL is configured', () => {
        const body = buildSliceSetBody(facts, { sourceId: 'mivend' });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.documentUrl).toBeUndefined();
    });

    it('is refused by the contract without the set part or with an unknown part', () => {
        const body = buildSliceSetBody(facts, options) as unknown as Record<string, unknown>;
        const without = { ...body };
        delete without.sliceSet;
        expect(approvalBodyViolations(without)).not.toEqual([]);
        expect(approvalBodyViolations({ ...body, salesPlan: {} })).not.toEqual([]);
    });
});
