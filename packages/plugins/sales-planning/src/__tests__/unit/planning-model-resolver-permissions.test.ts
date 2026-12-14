import { describe, expect, it } from 'vitest';
import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PlanningModelResolver } from '../../planning-model/planning-model.resolver';

const gate = (method: keyof PlanningModelResolver): unknown =>
    Reflect.getMetadata(PERMISSIONS_METADATA_KEY, PlanningModelResolver.prototype[method]);

describe('planning model permissions', () => {
    it('lets a plan reader read the kinds and the models', () => {
        const read = [CustomPermission.ReadSalesPlans.Permission];
        for (const method of ['planningModelKinds', 'planningModels', 'planningModel'] as const)
            expect(gate(method), method).toEqual(read);
    });

    it('keeps the write on the owner of the plan KPIs', () => {
        for (const method of [
            'createPlanningModel',
            'updatePlanningModel',
            'setPlanningModelActive',
            'setPlanningModelCompositionPolicy',
            'setPlanningModelReserveAllowed',
        ] as const)
            expect(gate(method), method).toEqual([CustomPermission.ManageSalesPlanKpis.Permission]);
    });
});
