import { describe, expect, it } from 'vitest';

import { AdministratorHolding, proposePositionRoles } from '../../position-role-proposal';
import { PositionRoleRule } from '../../position-role-resolution';

const hold = (
    administratorId: string,
    positionErpId: string,
    positionName: string,
    ...roleCodes: string[]
): AdministratorHolding => ({ administratorId, positionErpId, positionName, roleCodes });

const positions = [
    { erpId: 'p1', name: 'Manager for clients' },
    { erpId: 'p2', name: 'Manager for key clients' },
    { erpId: 'p3', name: 'Warehouse operator' },
    { erpId: 'p4', name: 'Manager operator' },
    { erpId: 'p5', name: 'Driver' },
];

describe('proposePositionRoles exact part', () => {
    it('proposes the majority role of a position', () => {
        const result = proposePositionRoles(
            [
                hold('1', 'p1', 'Manager for clients', 'manager'),
                hold('2', 'p1', 'Manager for clients', 'manager'),
                hold('3', 'p1', 'Manager for clients', 'operator'),
            ],
            positions,
            [],
        );
        expect(result.conflicts).toEqual([]);
        expect(result.positions).toEqual([
            expect.objectContaining({
                positionErpId: 'p1',
                roleCode: 'manager',
                agreeCount: 2,
                holderCount: 3,
            }),
        ]);
    });

    it('lists a split position as a conflict and proposes nothing for it', () => {
        const result = proposePositionRoles(
            [
                hold('1', 'p3', 'Warehouse operator', 'operator'),
                hold('2', 'p3', 'Warehouse operator', 'manager'),
            ],
            positions,
            [],
        );
        expect(result.positions).toEqual([]);
        expect(result.conflicts).toEqual([
            expect.objectContaining({ positionErpId: 'p3', holderCount: 2 }),
        ]);
    });

    it('omits a position without administrators and one already mapped to the same role', () => {
        const rule: PositionRoleRule = {
            id: '1',
            kind: 'position',
            positionErpId: 'p1',
            keyword: null,
            roleCode: 'manager',
            priority: 100,
        };
        const result = proposePositionRoles(
            [hold('1', 'p1', 'Manager for clients', 'manager'), hold('2', 'p2', 'x')],
            positions,
            [rule],
        );
        expect(result.positions).toEqual([]);
        expect(result.conflicts).toEqual([]);
    });
});

describe('proposePositionRoles keyword part', () => {
    it('proposes the first word with a coverage preview over all positions', () => {
        const result = proposePositionRoles(
            [
                hold('1', 'p1', 'Manager for clients', 'manager'),
                hold('2', 'p2', 'Manager for key clients', 'manager'),
                hold('3', 'p3', 'Warehouse operator', 'operator'),
            ],
            positions,
            [],
        );
        const manager = result.keywords.find(k => k.keyword === 'manager');
        expect(manager).toMatchObject({ roleCode: 'manager', matchCount: 3, holderCount: 2 });
        const operator = result.keywords.find(k => k.keyword === 'warehouse');
        expect(operator).toMatchObject({ roleCode: 'operator', matchCount: 1, ambiguousCount: 0 });
    });

    it('counts positions that also match a rule of another role as ambiguous', () => {
        const other: PositionRoleRule = {
            id: '9',
            kind: 'keyword',
            positionErpId: null,
            keyword: 'operator',
            roleCode: 'operator',
            priority: 100,
        };
        const result = proposePositionRoles(
            [hold('1', 'p1', 'Manager for clients', 'manager')],
            positions,
            [other],
        );
        expect(result.keywords[0]).toMatchObject({
            keyword: 'manager',
            matchCount: 3,
            ambiguousCount: 1,
        });
    });

    it('skips a word whose holders disagree and a keyword that already has a rule', () => {
        const existing: PositionRoleRule = {
            id: '1',
            kind: 'keyword',
            positionErpId: null,
            keyword: 'manager',
            roleCode: 'manager',
            priority: 100,
        };
        const result = proposePositionRoles(
            [
                hold('1', 'p1', 'Manager for clients', 'manager'),
                hold('2', 'p3', 'Warehouse operator', 'operator'),
                hold('3', 'p3', 'Warehouse operator', 'manager'),
            ],
            positions,
            [existing],
        );
        expect(result.keywords).toEqual([]);
    });
});
