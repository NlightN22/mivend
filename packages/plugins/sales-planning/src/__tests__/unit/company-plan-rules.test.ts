import { UserInputError } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import { assertLinesFitPlan, assertSingleMonth, isCompanyPlan } from '../../company-plan-rules';
import { validateLineTree, type LineDraft } from '../../line-tree';
import { companyAnchors, lockedLines, partKindOf, submitBlock } from '../../part-rules';

const line = (
    key: string,
    parentKey: string | null,
    kind: LineDraft['kind'],
    over: Partial<LineDraft> = {},
): LineDraft => ({
    key,
    parentKey,
    kind,
    subjectId: key,
    metric: 'turnover',
    targetAmount: 100,
    proposalAmount: null,
    amount: 100,
    ...over,
});

describe('company plan rules', () => {
    it('a plan without a department is a company plan', () => {
        expect(isCompanyPlan('financial')).toBe(true);
        expect(isCompanyPlan('territory')).toBe(false);
        expect(isCompanyPlan('distribution')).toBe(false);
    });

    it('a company plan holds company lines only and a department plan never one', () => {
        expect(() => assertLinesFitPlan(true, [{ kind: 'company' }])).not.toThrow();
        expect(() => assertLinesFitPlan(true, [{ kind: 'department' }])).toThrow(UserInputError);
        expect(() => assertLinesFitPlan(false, [{ kind: 'department' }])).not.toThrow();
        expect(() => assertLinesFitPlan(false, [{ kind: 'company' }])).toThrow(UserInputError);
    });

    it('a financial plan covers exactly one calendar month', () => {
        expect(() => assertSingleMonth('2026-12-01', '2026-12-31')).not.toThrow();
        expect(() => assertSingleMonth('2028-02-01', '2028-02-29')).not.toThrow();
        expect(() => assertSingleMonth('2026-12-01', '2027-01-31')).toThrow(UserInputError);
        expect(() => assertSingleMonth('2026-12-02', '2026-12-31')).toThrow(UserInputError);
        expect(() => assertSingleMonth('2026-12-01', '2026-12-30')).toThrow(UserInputError);
    });
});

describe('company lines in the plan tree', () => {
    it('a company line is a top line and a leaf', () => {
        expect(() => validateLineTree([line('c1', null, 'company')])).not.toThrow();
        expect(() =>
            validateLineTree([line('c1', null, 'company'), line('d1', 'c1', 'department')]),
        ).toThrow('cannot sit under');
        expect(() =>
            validateLineTree([line('d1', null, 'department'), line('c1', 'd1', 'company')]),
        ).toThrow('cannot sit under');
    });

    it('a company repeats neither within a KPI nor as a sibling', () => {
        expect(() =>
            validateLineTree([
                line('c1', null, 'company', { subjectId: 'org-1' }),
                line('c2', null, 'company', { subjectId: 'org-1' }),
            ]),
        ).toThrow('repeats a sibling');
        expect(() =>
            validateLineTree([
                line('c1', null, 'company', { subjectId: 'org-1' }),
                line('c2', null, 'company', { subjectId: 'org-1', metric: 'margin' }),
            ]),
        ).not.toThrow();
    });

    it('submits a company line although nothing is planned below it', () => {
        expect(partKindOf('company')).toBe('company');
        const input = (
            kind: 'company' | 'department' | 'distribution',
        ): Parameters<typeof submitBlock>[0] => ({
            lines: [{ id: 1, parentLineId: null, kind, subjectId: 'org-1' }],
            anchorLineId: 1,
            owned: true,
            versionIsDraft: true,
            statusOf: () => null,
        });
        expect(submitBlock(input('company'))).toBeNull();
        expect(submitBlock(input('department'))).toBe('EMPTY');
        expect(submitBlock(input('distribution'))).toBe('DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE');
    });

    it('anchors the KPI lines of one company at its first line and locks them together', () => {
        const line = (
            id: number,
            subjectId: string,
        ): Parameters<typeof companyAnchors>[0][number] => ({
            id,
            parentLineId: null,
            kind: 'company' as const,
            subjectId,
        });
        const lines = [line(3, 'org-1'), line(1, 'org-1'), line(2, 'org-2')];
        expect([...companyAnchors(lines)].sort()).toEqual([
            [1, 1],
            [2, 2],
            [3, 1],
        ]);
        expect([...lockedLines(lines, [{ anchorLineId: 1, status: 'submitted' }])].sort()).toEqual([
            1, 3,
        ]);
    });
});
