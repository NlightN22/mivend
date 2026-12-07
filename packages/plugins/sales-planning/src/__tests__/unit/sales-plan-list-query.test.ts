import { describe, expect, it } from 'vitest';

import { ownerSql } from '../../sales-plan-list-query';
import type { PlanScope } from '../../sales-plan-scope.service';

const scope = (over: Partial<PlanScope>): PlanScope => ({
    kind: 'own',
    administratorId: null,
    callerErpId: null,
    readErpIds: new Set(),
    teamErpIds: new Set(),
    teamAdministratorIds: [],
    ...over,
});

describe('ownerSql', () => {
    it('exposes the owner plainly to the company-wide scope', () => {
        const { sql, params } = ownerSql(scope({ kind: 'all' }));
        expect(sql).not.toContain('CASE');
        expect(params).toEqual({});
    });

    it('gates the owner by own plans and by the plans of owners in the reporting team', () => {
        const { sql, params } = ownerSql(
            scope({
                kind: 'team',
                administratorId: '7',
                teamAdministratorIds: ['7', '8'],
            }),
        );
        expect(sql).toContain('CASE WHEN');
        expect(params).toEqual({ planOwnerSelf: '7', planOwnerTeam: ['7', '8'] });
    });

    it('hides the owner entirely from a caller with no whole-plan reads', () => {
        expect(ownerSql(scope({})).sql).toBe('NULL');
    });
});
