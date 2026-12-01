import { describe, expect, it } from 'vitest';

import {
    canCreateTerritory,
    canReadTerritory,
    canWriteTerritory,
    visibilityClause,
} from '../../scope-rules';
import type { TerritoryScope } from '../../types';

const all: TerritoryScope = {
    kind: 'all',
    administratorId: '1',
    teamAdministratorIds: null,
    teamErpIds: null,
};
const head: TerritoryScope = {
    kind: 'team',
    administratorId: '2',
    teamAdministratorIds: ['2', '5', '6'],
    teamErpIds: ['e2', 'e5', 'e6'],
};
const manager: TerritoryScope = {
    kind: 'own',
    administratorId: '3',
    teamAdministratorIds: null,
    teamErpIds: null,
};

describe('territory scope rules', () => {
    it('a head reads and writes the territories led by the own team, a manager reads own territories and writes none', () => {
        expect(canReadTerritory(head, { headAdministratorId: '5' }, false)).toBe(true);
        expect(canReadTerritory(head, { headAdministratorId: '9' }, false)).toBe(false);
        expect(canReadTerritory(head, { headAdministratorId: '9' }, true)).toBe(true);
        expect(canWriteTerritory(head, { headAdministratorId: '2' })).toBe(true);
        expect(canWriteTerritory(head, { headAdministratorId: '9' })).toBe(false);
        expect(canReadTerritory(manager, { headAdministratorId: '2' }, true)).toBe(true);
        expect(canReadTerritory(manager, { headAdministratorId: '2' }, false)).toBe(false);
        expect(canWriteTerritory(manager, { headAdministratorId: '2' })).toBe(false);
        expect(canWriteTerritory(all, { headAdministratorId: 'x' })).toBe(true);
    });

    it('creating needs the head inside the own team; a manager creates nothing', () => {
        expect(canCreateTerritory(head, '6')).toBe(true);
        expect(canCreateTerritory(head, '9')).toBe(false);
        expect(canCreateTerritory(manager, '3')).toBe(false);
        expect(canCreateTerritory(all, '9')).toBe(true);
    });

    it('the visibility clause is absent for all and closed for an empty team', () => {
        expect(visibilityClause(all)).toBeNull();
        expect(visibilityClause({ ...head, teamAdministratorIds: [] })?.sql).toBe('1 = 0');
        expect(visibilityClause({ ...manager, administratorId: null })?.sql).toBe('1 = 0');
        expect(visibilityClause(head, '2026-05-01')?.params).toEqual({
            scopeTeam: ['2', '5', '6'],
            scopeToday: '2026-05-01',
        });
        expect(visibilityClause(manager, '2026-05-01')?.params).toEqual({
            scopeAdministrator: '3',
            scopeToday: '2026-05-01',
        });
    });

    it('a head clause matches the head or the open assignee of the team, the date predicate keeps a future end', () => {
        const sql = visibilityClause(head, '2026-05-01')?.sql ?? '';
        expect(sql).toContain('"t"."headAdministratorId" IN (:...scopeTeam)');
        expect(sql).toContain('"sa"."administratorId" IN (:...scopeTeam)');
        expect(sql).toContain('"sa"."validTo" > :scopeToday');
        expect(sql).not.toMatch(/"validTo" IS NULL AND/);
    });
});
