import { describe, expect, it } from 'vitest';

import {
    normalizeKeyword,
    PositionRoleRule,
    resolvePositionRole,
} from '../../position-role-resolution';

let seq = 0;
const exact = (positionErpId: string, roleCode: string): PositionRoleRule => ({
    id: String(++seq),
    kind: 'position',
    positionErpId,
    keyword: null,
    roleCode,
    priority: 100,
});
const word = (keyword: string, roleCode: string, priority = 100): PositionRoleRule => ({
    id: String(++seq),
    kind: 'keyword',
    positionErpId: null,
    keyword,
    roleCode,
    priority,
});

describe('resolvePositionRole', () => {
    it('an exact position row beats a matching keyword rule', () => {
        const rules = [word('manager', 'manager', 1), exact('pos-1', 'department-head')];
        const result = resolvePositionRole('pos-1', 'Manager of clients', rules);
        expect(result.status).toBe('suggested');
        expect(result.roleCode).toBe('department-head');
    });

    it('matches a keyword case-insensitively inside the name', () => {
        const result = resolvePositionRole('pos-9', 'Senior MANAGER for key clients', [
            word('manager', 'manager'),
        ]);
        expect(result.roleCode).toBe('manager');
    });

    it('the lowest priority number wins between different roles', () => {
        const rules = [word('operator', 'operator', 5), word('cash', 'manager', 10)];
        const result = resolvePositionRole('p', 'Cash operator', rules);
        expect(result.roleCode).toBe('operator');
        expect(result.rules).toHaveLength(1);
    });

    it('equal priority with different roles is ambiguous, with no suggestion', () => {
        const rules = [word('operator', 'operator'), word('cash', 'manager')];
        const result = resolvePositionRole('p', 'Cash operator', rules);
        expect(result.status).toBe('ambiguous');
        expect(result.roleCode).toBeNull();
        expect(result.rules).toHaveLength(2);
    });

    it('equal priority with the same role is not ambiguous', () => {
        const rules = [word('operator', 'operator'), word('cash', 'operator')];
        expect(resolvePositionRole('p', 'Cash operator', rules).roleCode).toBe('operator');
    });

    it('a name that matches nothing, or a missing name, has no suggestion', () => {
        const rules = [word('manager', 'manager')];
        expect(resolvePositionRole('p', 'Driver', rules).status).toBe('none');
        expect(resolvePositionRole(null, null, rules).status).toBe('none');
    });
});

describe('normalizeKeyword', () => {
    it('trims and lowercases', () => {
        expect(normalizeKeyword('  Manager ')).toBe('manager');
    });

    it('rejects an empty or blank keyword', () => {
        expect(() => normalizeKeyword('   ')).toThrow();
        expect(() => normalizeKeyword('')).toThrow();
    });
});
