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
    members: ['A', 'B', 'C', 'D'].map(name => ({ name, validFrom: '2027-01-01', validTo: null })),
    rules: [],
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
            sliceSet: { code: 'focus-brands', activeMemberCount: 4, activeRuleCount: 0, rules: [] },
        });
    });

    it('lists the member names with their dates and the rule texts, counts equal the lists', () => {
        const body = buildSliceSetBody(
            {
                ...facts,
                rules: [
                    { text: 'Включить: Бренд: X', validFrom: '2027-01-01', validTo: '2027-06-01' },
                ],
            },
            options,
        );
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.sliceSet.members[0]).toEqual({ name: 'A', validFrom: '2027-01-01' });
        expect(body.sliceSet.rules).toEqual([
            { text: 'Включить: Бренд: X', validFrom: '2027-01-01', validTo: '2027-06-01' },
        ]);
        expect(body.sliceSet.activeRuleCount).toBe(1);
    });

    it('is refused by the contract when a list is missing or a member has no name', () => {
        const body = buildSliceSetBody(facts, options);
        const noMembers: Record<string, unknown> = { ...body.sliceSet };
        delete noMembers.members;
        expect(approvalBodyViolations({ ...body, sliceSet: noMembers })).not.toEqual([]);
        const unnamed = { ...body.sliceSet, members: [{ name: '' }] };
        expect(approvalBodyViolations({ ...body, sliceSet: unnamed })).not.toEqual([]);
    });

    it('accepts 5000 members and 1000 rules and refuses one more of each', () => {
        const many = (n: number): SliceSetFacts => ({
            ...facts,
            members: Array.from({ length: n }, (_, i) => ({
                name: `M${i}`,
                validFrom: null,
                validTo: null,
            })),
            rules: Array.from({ length: n / 5 }, (_, i) => ({
                text: `R${i}`,
                validFrom: null,
                validTo: null,
            })),
        });
        expect(approvalBodyViolations(buildSliceSetBody(many(5000), options))).toEqual([]);
        const over = buildSliceSetBody(many(5005), options);
        expect(approvalBodyViolations(over)).not.toEqual([]);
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
