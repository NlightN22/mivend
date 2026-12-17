import type { PlanScope } from '../../sales-plan-scope.service';

export const scopeOf = (
    kind: PlanScope['kind'],
    administratorId: string,
    erpId: string,
    territoryIds: string[] = [],
    team: Record<string, string> = {},
): PlanScope => ({
    kind,
    administratorId,
    callerErpId: erpId,
    readErpIds: new Set([erpId, ...Object.keys(team)]),
    teamErpIds: new Set(kind === 'team' ? [erpId, ...Object.keys(team)] : []),
    teamAdministratorIds: kind === 'team' ? [administratorId, ...Object.values(team)] : [],
    territoryIds: new Set(territoryIds),
});

export const director = (): PlanScope => scopeOf('all', '1', 'director');
export const head = (territoryIds: string[]): PlanScope =>
    scopeOf('team', '8', 'head-1', territoryIds, { 'mgr-1': '9' });
export const manager = (territoryIds: string[]): PlanScope =>
    scopeOf('own', '9', 'mgr-1', territoryIds);
