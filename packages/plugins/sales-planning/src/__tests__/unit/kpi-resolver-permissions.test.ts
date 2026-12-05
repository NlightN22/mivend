import { describe, expect, it } from 'vitest';
import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { SalesPlanningKpiResolver } from '../../sales-planning-kpi.resolver';
import { SalesPlanningSliceRuleResolver } from '../../sales-planning-slice-rule.resolver';

const READ = [CustomPermission.ReadSalesPlans.Permission];
const MANAGE = [CustomPermission.ManageSalesPlanKpis.Permission];
const gate = (method: keyof SalesPlanningKpiResolver): unknown =>
    Reflect.getMetadata(PERMISSIONS_METADATA_KEY, SalesPlanningKpiResolver.prototype[method]);

describe('KPI and slice set permissions', () => {
    it('lets a plan reader read the slice set list and its members, nothing more', () => {
        expect(gate('salesSliceSets')).toEqual(READ);
        expect(gate('salesSliceSet')).toEqual(READ);
        expect(gate('salesSliceSetMembers')).toEqual(READ);
    });

    it('keeps every write and the member picker on ManageSalesPlanKpis', () => {
        const writes: Array<keyof SalesPlanningKpiResolver> = [
            'salesSliceSubjectOptions',
            'createSalesSliceSet',
            'renameSalesSliceSet',
            'addSalesSliceMembers',
            'endSalesSliceMember',
            'removeSalesSliceMember',
            'createSalesPlanKpi',
            'updateSalesPlanKpi',
            'setSalesPlanKpiActive',
        ];
        for (const method of writes) expect(gate(method), method).toEqual(MANAGE);
    });

    it('lets a plan reader read product rules and their products; drafts and changes are the owner only', () => {
        const rule = (method: keyof SalesPlanningSliceRuleResolver): unknown =>
            Reflect.getMetadata(
                PERMISSIONS_METADATA_KEY,
                SalesPlanningSliceRuleResolver.prototype[method],
            );
        expect(rule('salesSliceRules')).toEqual(READ);
        expect(rule('salesSliceProducts')).toEqual(READ);
        for (const method of [
            'salesSliceRuleDates',
            'previewSalesSliceRules',
            'previewSalesSliceProductList',
            'setSalesSliceRules',
        ] as const) {
            expect(rule(method), method).toEqual(MANAGE);
        }
    });
});
