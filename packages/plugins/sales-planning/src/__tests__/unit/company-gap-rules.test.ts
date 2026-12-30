import { describe, expect, it } from 'vitest';

import {
    companyGapKpi,
    departmentState,
    sumByMetric,
    type GapDepartmentRow,
} from '../../gap/company-gap-rules';

const row = (
    number: string,
    amount: number | null,
    state: GapDepartmentRow['state'],
): GapDepartmentRow => ({
    departmentErpId: `d-${number}`,
    departmentName: `Department ${number}`,
    planId: number,
    number,
    amount,
    state,
});

describe('company plan against the departments', () => {
    it('is the company amount minus the counted departments only', () => {
        const kpi = companyGapKpi('turnover', 'Turnover', 'money', 1000, [
            row('1', 600, 'counted'),
            row('2', 300, 'counted'),
            row('3', null, 'notApproved'),
        ]);
        expect([kpi.departmentsAmount, kpi.gap]).toEqual([900, 100]);
    });

    it('is negative when the departments plan more than the company', () => {
        const kpi = companyGapKpi('turnover', 'Turnover', 'money', 1000, [
            row('1', 700, 'counted'),
            row('2', 500, 'counted'),
        ]);
        expect(kpi.gap).toBe(-200);
    });

    it('is the whole company amount when no department is counted', () => {
        const kpi = companyGapKpi('turnover', 'Turnover', 'money', 1000, [
            row('1', null, 'otherPeriod'),
        ]);
        expect([kpi.departmentsAmount, kpi.gap]).toEqual([0, 1000]);
        expect(companyGapKpi('turnover', 'Turnover', 'money', 1000, []).gap).toBe(1000);
    });

    it('counts a department plan only when approved, of the whole month and on the same basis', () => {
        expect(departmentState({ approved: true, samePeriod: true, sameBasis: true })).toBe(
            'counted',
        );
        expect(departmentState({ approved: false, samePeriod: true, sameBasis: true })).toBe(
            'notApproved',
        );
        expect(departmentState({ approved: true, samePeriod: false, sameBasis: true })).toBe(
            'otherPeriod',
        );
        expect(departmentState({ approved: true, samePeriod: true, sameBasis: false })).toBe(
            'otherBasis',
        );
    });

    it('merges the company rows of one KPI from two company plans of the month', () => {
        const rows = [
            { metric: 'turnover', amount: '600' },
            { metric: 'weight', amount: '5' },
            { metric: 'turnover', amount: '400' },
        ];
        expect(sumByMetric(rows)).toEqual([
            { metric: 'turnover', amount: '1000' },
            { metric: 'weight', amount: '5' },
        ]);
    });
});
