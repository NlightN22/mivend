import { describe, expect, it } from 'vitest';
import { CustomPermission } from '@mivend/plugin-access-control';
import { listFilterClause } from 'shared';

import { toTree, toSubjectId, toSubjectType, toUuid } from '../../scope-input';
import { validateTree } from '../../scope-validate';
import { NEVER_FIELD, SLICES, scopeFilterConfig, sliceByKey } from '../../slices/slice-registry';
import type { CriterionNode, GroupNode } from '../../types';

const crit = (
    sliceKey: string,
    operator: string,
    value: unknown,
    exclude = false,
): CriterionNode => ({
    sliceKey,
    operator,
    value,
    exclude,
});
const root = (criteria: CriterionNode[], groups: GroupNode[] = []): GroupNode => ({
    operator: 'AND',
    criteria,
    groups,
});
const anyone = (): boolean => true;
const codeOf = (fn: () => unknown): unknown => {
    try {
        fn();
    } catch (error) {
        return (error as { code?: string }).code;
    }
    return undefined;
};

describe('validateTree', () => {
    it('refuses an empty scope and one with only exclusions; all is chosen explicitly', () => {
        expect(codeOf(() => validateTree(root([]), 'counterparty', anyone))).toBe('SCOPE_EMPTY');
        expect(
            codeOf(() =>
                validateTree(
                    root([crit('counterparty.region', 'in', ['r'], true)]),
                    'counterparty',
                    anyone,
                ),
            ),
        ).toBe('SCOPE_EMPTY');
        expect(validateTree(root([crit('all', 'all', null)]), 'counterparty', anyone)).toHaveLength(
            1,
        );
    });

    it('refuses excluding all, an unknown slice, a slice of another subject and a foreign operator', () => {
        const check = (
            c: CriterionNode,
            subject: 'counterparty' | 'product' = 'counterparty',
        ): unknown =>
            codeOf(() => validateTree(root([crit('all', 'all', null), c]), subject, anyone));
        expect(
            codeOf(() =>
                validateTree(
                    root([crit('all', 'all', null), crit('all', 'all', null, true)]),
                    'counterparty',
                    anyone,
                ),
            ),
        ).toBe('SCOPE_INVALID_VALUE');
        expect(check(crit('nope', 'in', [1]))).toBe('SCOPE_UNKNOWN_SLICE');
        expect(check(crit('product.brand', 'in', [1]))).toBe('SCOPE_UNKNOWN_SLICE');
        expect(check(crit('counterparty.branch', 'gt', 1))).toBe('SCOPE_OPERATOR_NOT_ALLOWED');
        expect(check(crit('counterparty.branch', 'isNull', true))).toBe(
            'SCOPE_OPERATOR_NOT_ALLOWED',
        );
        expect(check(crit('counterparty.branch', 'in', null))).toBe('SCOPE_INVALID_VALUE');
        expect(check(crit('product.brand', 'in', [1]), 'product')).toBeUndefined();
    });

    it('refuses a slice the caller has no permission for', () => {
        const tree = root([crit('counterparty.creditLimit', 'gt', 1)]);
        expect(codeOf(() => validateTree(tree, 'counterparty', def => !def.access))).toBe(
            'SCOPE_SLICE_FORBIDDEN',
        );
        expect(validateTree(tree, 'counterparty', anyone)).toHaveLength(1);
    });

    it('refuses groups nested too deep and too many criteria', () => {
        const deep = root(
            [crit('all', 'all', null)],
            [root([], [root([crit('all', 'all', null)])])],
        );
        expect(codeOf(() => validateTree(deep, 'counterparty', anyone))).toBe('SCOPE_TOO_DEEP');
        const many = root(Array.from({ length: 31 }, () => crit('all', 'all', null)));
        expect(codeOf(() => validateTree(many, 'counterparty', anyone))).toBe(
            'SCOPE_TOO_MANY_CRITERIA',
        );
    });
});

describe('slice registry', () => {
    it('has unique keys, prefixed by their subject, and only operators of their value kind', () => {
        const keys = SLICES.map(s => s.key);
        expect(new Set(keys).size).toBe(keys.length);
        const allowed: Record<string, string[]> = {
            string: ['eq', 'notEq', 'contains', 'notContains', 'in', 'notIn'],
            id: ['eq', 'notEq', 'in', 'notIn'],
            boolean: ['eq'],
            number: ['eq', 'gt', 'gte', 'lt', 'lte', 'between'],
            date: ['eq', 'before', 'after', 'between'],
        };
        for (const slice of SLICES) {
            expect(slice.key.startsWith(`${slice.subject}.`)).toBe(true);
            expect(slice.operators.length).toBeGreaterThan(0);
            for (const op of slice.operators) expect(allowed[slice.field.kind]).toContain(op);
            expect(slice.field.sql).not.toContain(';');
        }
    });

    it('every aggregate slice carries a data date and an allowed age; every access name is a real permission', () => {
        const permissions = Object.values(CustomPermission).map(p => p.Permission as string);
        for (const slice of SLICES) {
            if (slice.freshness !== 'live') {
                expect(slice.dataDateSql).toBeTruthy();
                expect(slice.freshnessMaxAgeHours).toBeGreaterThan(0);
            }
            if (slice.access) expect(permissions).toContain(slice.access);
        }
        expect(sliceByKey('counterparty.creditLimit')?.access).toBe('ReadCounterpartyCredit');
    });

    it('feeds every slice to the shared list filter engine with its first operator', () => {
        const samples: Record<string, unknown> = {
            string: ['a'],
            id: [1],
            boolean: true,
            number: 5,
            date: '2026-01-01',
        };
        for (const slice of SLICES) {
            const config = scopeFilterConfig(slice.subject);
            const op = slice.operators[0];
            const value =
                ['contains', 'notContains', 'eq'].includes(op) && slice.field.kind === 'string'
                    ? 'a'
                    : samples[slice.field.kind];
            const built = listFilterClause(config, { [slice.key]: { [op]: value } }, 'p_');
            expect(built?.sql).toBeTruthy();
        }
        expect(scopeFilterConfig('order').fields[NEVER_FIELD]).toBeDefined();
    });
});

describe('input parsing', () => {
    it('keeps the group tree and rejects a bad group operator, subject type, id or uuid', () => {
        const tree = toTree({
            operator: 'OR',
            criteria: [{ sliceKey: 'all', operator: 'all' }],
            groups: [{ operator: 'AND', criteria: [] }],
        });
        expect(tree).toEqual({
            operator: 'OR',
            criteria: [{ sliceKey: 'all', operator: 'all', value: null, exclude: false }],
            groups: [{ operator: 'AND', criteria: [], groups: [] }],
        });
        expect(codeOf(() => toTree({ operator: 'XOR', criteria: [] }))).toBe('SCOPE_INVALID_VALUE');
        expect(codeOf(() => toSubjectType('contract'))).toBe('SCOPE_INVALID_VALUE');
        expect(codeOf(() => toSubjectId('0'))).toBe('SCOPE_SUBJECT_NOT_FOUND');
        expect(codeOf(() => toUuid('not-a-uuid'))).toBe('SCOPE_INVALID_VALUE');
        expect(toSubjectId('42')).toBe(42);
    });
});
