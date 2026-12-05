import { describe, expect, it } from 'vitest';

import { asGraphql } from '../as-graphql';

const UUID = '3f2b8c1e-9a4d-4e6b-8f10-2d7c5a9b1e34';

describe('range change acknowledgements as GraphQL sends them', () => {
    it.each([
        [
            'submitSalesPlanVersion',
            `mutation ($versionId: ID!, $acknowledgedRangeChanges: [String!]) {
                submitSalesPlanVersion(versionId: $versionId, acknowledgedRangeChanges: $acknowledgedRangeChanges) { id } }`,
        ],
        [
            'submitSalesPlanPart',
            `mutation ($anchorLineId: ID!, $acknowledgedRangeChanges: [String!]) {
                submitSalesPlanPart(anchorLineId: $anchorLineId, acknowledgedRangeChanges: $acknowledgedRangeChanges) { id } }`,
        ],
    ])('reach %s as the uuids that were sent', (_name, operation) => {
        const args = asGraphql(operation, { acknowledgedRangeChanges: [UUID] });
        expect(args.acknowledgedRangeChanges).toEqual([UUID]);
    });
});

describe('a dismissed range change as GraphQL sends it', () => {
    it('reaches the mutation as the uuid that was sent', () => {
        const args = asGraphql(
            `mutation ($planId: ID!, $changeUuid: String!, $comment: String!) {
                dismissSalesPlanRangeChange(planId: $planId, changeUuid: $changeUuid, comment: $comment) }`,
            { planId: '1', changeUuid: UUID, comment: 'x' },
        );
        expect(args.changeUuid).toBe(UUID);
    });
});
