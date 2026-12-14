import { describe, expect, it } from 'vitest';
import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { SalesPlanAllocationResolver } from '../../sales-plan-allocation.resolver';

const gate = (method: keyof SalesPlanAllocationResolver): unknown =>
    Reflect.getMetadata(PERMISSIONS_METADATA_KEY, SalesPlanAllocationResolver.prototype[method]);

describe('allocation permissions', () => {
    it('asks for the right to edit plans for the dry run and the write', () => {
        for (const method of ['previewSalesPlanAllocation', 'allocateSalesPlanLine'] as const)
            expect(gate(method), method).toEqual([CustomPermission.EditSalesPlans.Permission]);
    });
});
