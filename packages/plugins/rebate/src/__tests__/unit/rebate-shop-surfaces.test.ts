import { describe, expect, it } from 'vitest';
import { Kind, type ObjectTypeExtensionNode } from 'graphql';

import { rebateShopSchema } from '../../rebate-shop.schema';

// Internal rebates are the default: every client query needs its own "unpublished stays hidden" test
// (rebate-internal-surfaces or rebate-client-program-read .int.test.ts) before it is added to this list.
describe('client surfaces of rebates', () => {
    it('are exactly the queries covered by the publication tests', () => {
        const names = rebateShopSchema.definitions
            .filter((d): d is ObjectTypeExtensionNode => d.kind === Kind.OBJECT_TYPE_EXTENSION)
            .flatMap(d => d.fields?.map(f => f.name.value) ?? []);
        expect(names.sort()).toEqual([
            'acceptRebateProgramTerms',
            'applyForRebateProgram',
            'rebateAgreementsForMe',
            'rebateOpenProgramsForMe',
            'rebateProgramsForMe',
            'rebateProgressForMe',
            'rebateSettlementsForMe',
        ]);
    });
});
