import { describe, expect, it } from 'vitest';

import { ownerSql } from '../../sales-plan-list-query';
import type { PlanScope } from '../../sales-plan-scope.service';

const scope = (over: Partial<PlanScope>): PlanScope => ({
    kind: 'own',
    administratorId: null,
    callerErpId: null,
    readErpIds: new Set(),
    departmentErpIds: null,
    rootDepartmentErpId: null,
    ...over,
});

describe('ownerSql', () => {
    it('exposes the owner plainly to the company-wide scope', () => {
        const { sql, params } = ownerSql(scope({ kind: 'all' }));
        expect(sql).not.toContain('CASE');
        expect(params).toEqual({});
    });

    it('gates the owner by own plans and by departments above the root for a department scope', () => {
        const { sql, params } = ownerSql(
            scope({
                kind: 'department',
                administratorId: '7',
                departmentErpIds: ['root', 'child'],
                rootDepartmentErpId: 'root',
            }),
        );
        expect(sql).toContain('CASE WHEN');
        expect(params).toEqual({ planOwnerSelf: '7', planOwnerAbove: ['child'] });
    });

    it('hides the owner entirely from a caller with no whole-plan reads', () => {
        expect(ownerSql(scope({})).sql).toBe('NULL');
    });
});
