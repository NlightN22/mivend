import { describe, expect, it } from 'vitest';

import {
    canReadTerritory,
    canWriteTerritory,
    departmentSubtree,
    visibilityClause,
} from '../../scope-rules';
import type { TerritoryScope } from '../../types';

const all: TerritoryScope = { kind: 'all', administratorId: '1', departmentErpIds: null };
const head: TerritoryScope = {
    kind: 'department',
    administratorId: '2',
    departmentErpIds: ['d1', 'd1-sub'],
};
const manager: TerritoryScope = { kind: 'own', administratorId: '3', departmentErpIds: null };

describe('territory scope rules', () => {
    it('builds the department subtree and survives a cycle', () => {
        const departments = [
            { erpId: 'd1', parentErpId: null },
            { erpId: 'd1-sub', parentErpId: 'd1' },
            { erpId: 'd2', parentErpId: 'd1-sub' },
            { erpId: 'other', parentErpId: null },
        ];
        expect(departmentSubtree('d1', departments).sort()).toEqual(['d1', 'd1-sub', 'd2']);
        const cycle = [
            { erpId: 'a', parentErpId: 'b' },
            { erpId: 'b', parentErpId: 'a' },
        ];
        expect(departmentSubtree('a', cycle).sort()).toEqual(['a', 'b']);
    });

    it('a head reads and writes the subtree only, a manager reads own territories and writes none', () => {
        expect(canReadTerritory(head, { departmentErpId: 'd1-sub' }, false)).toBe(true);
        expect(canReadTerritory(head, { departmentErpId: 'd9' }, true)).toBe(false);
        expect(canWriteTerritory(head, { departmentErpId: 'd1' })).toBe(true);
        expect(canWriteTerritory(head, { departmentErpId: 'd9' })).toBe(false);
        expect(canReadTerritory(manager, { departmentErpId: 'd1' }, true)).toBe(true);
        expect(canReadTerritory(manager, { departmentErpId: 'd1' }, false)).toBe(false);
        expect(canWriteTerritory(manager, { departmentErpId: 'd1' })).toBe(false);
        expect(canWriteTerritory(all, { departmentErpId: 'x' })).toBe(true);
    });

    it('the visibility clause is absent for all and closed for a head without a department', () => {
        expect(visibilityClause(all)).toBeNull();
        expect(visibilityClause({ ...head, departmentErpIds: [] })?.sql).toBe('1 = 0');
        expect(visibilityClause({ ...manager, administratorId: null })?.sql).toBe('1 = 0');
        expect(visibilityClause(head)?.params).toEqual({ scopeDepartments: ['d1', 'd1-sub'] });
        expect(visibilityClause(manager, '2026-05-01')?.params).toEqual({
            scopeAdministrator: '3',
            scopeToday: '2026-05-01',
        });
    });

    it('the manager clause uses the date predicate, so a future-dated end still counts', () => {
        const sql = visibilityClause(manager, '2026-05-01')?.sql ?? '';
        expect(sql).toContain('"sa"."validFrom" <= :scopeToday');
        expect(sql).toContain('"sa"."validTo" > :scopeToday');
        expect(sql).not.toMatch(/"validTo" IS NULL AND/);
    });
});
