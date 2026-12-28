import { describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import type { AdministratorService, RequestContext } from '@vendure/core';

import { AccessScopeService } from '../../access-scope.service';
import type { ReportingHierarchyService } from '../../hierarchy/reporting-hierarchy.service';
import type { RoleScopeConfigService } from '../../role-scope-config.service';
import type { VisibilityGrantReader } from '../../visibility-grant-reader.service';
import type { AccessScope } from '../../types';

const requestOf = (query?: string): RequestContext =>
    ({
        activeUserId: 'user-1',
        req: query ? { body: { query } } : undefined,
    }) as unknown as RequestContext;
const ctx = requestOf('query Q { customers { id } }');

function build(
    maxScope: 'own' | 'department' | 'all',
    team: string[],
): { service: AccessScopeService; teamLookup: ReturnType<typeof vi.fn> } {
    const teamLookup = vi.fn().mockResolvedValue({ administratorIds: team, erpIds: [] });
    const service = new AccessScopeService(
        {
            findOneByUserId: vi.fn().mockResolvedValue({
                id: 5,
                customFields: { branchId: 'branch-a' },
                user: { roles: [{ code: 'r' }] },
            }),
        } as unknown as AdministratorService,
        { maxScopeFor: vi.fn().mockResolvedValue(maxScope) } as unknown as RoleScopeConfigService,
        { activeManagerIds: vi.fn().mockResolvedValue([]) } as unknown as VisibilityGrantReader,
        { team: teamLookup } as unknown as ReportingHierarchyService,
    );
    return { service, teamLookup };
}

describe('reporting team in the counterparty scope (#467)', () => {
    it('a branch-scoped viewer gets the subordinates, without themselves', async () => {
        const { service } = build('department', ['5', '7', '9']);
        const scope = await service.resolveCounterpartyScope(ctx);
        expect(scope.teamManagerIds).toEqual(['7', '9']);
    });

    it('a team over the bound is flagged, and a clause that asks for the team is refused', async () => {
        const { service, teamLookup } = build('department', []);
        teamLookup.mockRejectedValue(new QueryTooLargeError(5000));
        const scope = await service.resolveCounterpartyScope(ctx);
        expect(scope.kind).toBe('department');
        expect(scope.teamManagerIds).toBeUndefined();
        expect(scope.teamTooLarge).toBe(true);
        expect(() => service.managerClause(scope, 'c', 'visibleManagerIds', true)).toThrow(
            QueryTooLargeError,
        );
        expect(service.managerClause(scope, 'c')).not.toBeNull();
    });

    it('the team is a property of the person: any kind of request gets it', async () => {
        const { service, teamLookup } = build('department', ['5', '7']);
        const cases = [
            requestOf('mutation M { confirmOrder(id: 1) { id } }'),
            requestOf('query Q { a } mutation M { b }'),
            requestOf('{ not graphql'),
            requestOf(),
        ];
        for (const c of cases) {
            expect((await service.resolveCounterpartyScope(c)).teamManagerIds).toEqual(['7']);
            expect((await service.resolvePartnerScope(c)).teamManagerIds).toEqual(['7']);
        }
        // The per-request memo lives in ReportingHierarchyService; here one load per resource scope.
        expect(teamLookup).toHaveBeenCalledTimes(cases.length * 2);
    });

    it('the memo holds one scope per resource and request', async () => {
        const { service, teamLookup } = build('department', ['5', '7']);
        const a = await service.resolveCounterpartyScope(ctx);
        const b = await service.resolveCounterpartyScope(ctx);
        expect(a).toBe(b);
        expect(teamLookup).toHaveBeenCalledTimes(1);
    });

    it('own and all scopes do not read the team', async () => {
        for (const kind of ['own', 'all'] as const) {
            const { service, teamLookup } = build(kind, ['5', '7']);
            expect((await service.resolveOrderScope(ctx)).teamManagerIds).toBeUndefined();
            expect(teamLookup).not.toHaveBeenCalled();
        }
    });

    it('a viewer without subordinates gets no team term', async () => {
        const { service } = build('department', ['5']);
        const scope = await service.resolveCounterpartyScope(ctx);
        expect(scope.teamManagerIds).toBeUndefined();
        expect(service.managerClause(scope, 'c', 'visibleManagerIds', true)).toEqual({
            sql: 'c."assignedManagerId" IN (:...visibleManagerIds)',
            params: { visibleManagerIds: ['5'] },
        });
    });
});

describe('managerClause with a team', () => {
    const service = new AccessScopeService({} as never, {} as never, {} as never);

    it('adds one array parameter, never an IN over the team', () => {
        const scope = {
            kind: 'department',
            administratorId: 5,
            grantedManagerIds: ['8'],
            teamManagerIds: ['7', '9'],
        } as AccessScope;
        expect(service.managerClause(scope, 'c', 'visibleManagerIds', true)).toEqual({
            sql: '(c."assignedManagerId" IN (:...visibleManagerIds) OR c."assignedManagerId" = ANY(:visibleManagerIdsTeam))',
            params: { visibleManagerIds: ['5', '8'], visibleManagerIdsTeam: ['7', '9'] },
        });
    });

    it('a team alone gives the single array term; an empty team gives none', () => {
        expect(
            service.managerClause(
                { kind: 'department', teamManagerIds: ['7'] } as AccessScope,
                'c',
                'visibleManagerIds',
                true,
            ),
        ).toEqual({
            sql: 'c."assignedManagerId" = ANY(:visibleManagerIdsTeam)',
            params: { visibleManagerIdsTeam: ['7'] },
        });
        expect(
            service.managerClause(
                { kind: 'department', teamManagerIds: [] } as AccessScope,
                'c',
                'visibleManagerIds',
                true,
            ),
        ).toBeNull();
    });

    it('without withTeam the clause never carries the team: the write-lookup default', () => {
        expect(
            service.managerClause(
                { kind: 'department', administratorId: 5, teamManagerIds: ['7'] } as AccessScope,
                'c',
            ),
        ).toEqual({
            sql: 'c."assignedManagerId" IN (:...visibleManagerIds)',
            params: { visibleManagerIds: ['5'] },
        });
    });
});

describe('the team never widens a write (#467)', () => {
    const service = new AccessScopeService({} as never, {} as never, {} as never);
    const scope = {
        kind: 'department',
        administratorId: 5,
        branchId: 'branch-a',
        teamManagerIds: ['7'],
    } as AccessScope;
    const row = (
        assignedManagerId: string,
        branchId: string,
    ): Parameters<AccessScopeService['assertCounterpartyWritableInScope']>[1] => ({
        assignedManagerId,
        branchId,
        departmentId: null,
    });

    it('refuses a subordinate customer of another branch, allows the own branch', () => {
        expect(() =>
            service.assertCounterpartyWritableInScope(scope, row('7', 'branch-b')),
        ).toThrow(ForbiddenError);
        expect(() =>
            service.assertCounterpartyWritableInScope(scope, row('7', 'branch-a')),
        ).not.toThrow();
    });
});
