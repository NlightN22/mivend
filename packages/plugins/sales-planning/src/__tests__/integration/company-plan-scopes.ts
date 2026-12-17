import type { PlanScope } from '../../sales-plan-scope.service';

export const person = (
    kind: PlanScope['kind'],
    administratorId: string,
    erpId: string,
    team: Record<string, string> = {},
): PlanScope => ({
    kind,
    administratorId,
    callerErpId: erpId,
    readErpIds: new Set([erpId, ...Object.keys(team)]),
    teamErpIds: new Set(kind === 'team' ? [erpId, ...Object.keys(team)] : []),
    teamAdministratorIds: kind === 'team' ? [administratorId, ...Object.values(team)] : [],
});
export const director = (): PlanScope => person('all', '1', 'director');
export const headTeam = (): PlanScope => person('team', '8', 'head-1', { 'mgr-1': '9' });
export const manager = (): PlanScope => person('own', '9', 'mgr-1');
