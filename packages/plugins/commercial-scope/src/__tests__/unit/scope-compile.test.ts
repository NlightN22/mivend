import { afterEach, describe, expect, it } from 'vitest';

import { compileScope } from '../../scope-compile';
import { scopeCondition } from '../../scope-sql';
import { sliceByKey } from '../../slices/slice-registry';
import type { CriterionNode, GroupNode } from '../../types';

const crit = (
    sliceKey: string,
    operator: string,
    value: unknown,
    exclude = false,
): CriterionNode => ({ sliceKey, operator, value, exclude });
const group = (
    operator: 'AND' | 'OR',
    criteria: CriterionNode[],
    groups: GroupNode[] = [],
): GroupNode => ({ operator, criteria, groups });

const NEVER = { __never: { eq: true } };
const ALWAYS = { __never: { eq: false } };

describe('compileScope', () => {
    it('compiles AND and OR groups onto the list filter form', () => {
        const tree = group(
            'AND',
            [crit('counterparty.branch', 'in', ['a'])],
            [
                group('OR', [
                    crit('counterparty.priceType', 'in', ['x']),
                    crit('counterparty.active', 'eq', true),
                ]),
            ],
        );
        expect(compileScope(tree).include).toEqual({
            _and: [
                { 'counterparty.branch': { in: ['a'] } },
                {
                    _or: [
                        { 'counterparty.priceType': { in: ['x'] } },
                        { 'counterparty.active': { eq: true } },
                    ],
                },
            ],
        });
        expect(compileScope(tree).exclude).toBeNull();
    });

    it('collects exclusions from every level into one list that wins over the inclusions', () => {
        const tree = group(
            'OR',
            [
                crit('counterparty.branch', 'in', ['a']),
                crit('counterparty.member', 'in', [1], true),
            ],
            [group('AND', [crit('counterparty.region', 'in', ['r'], true)])],
        );
        const compiled = compileScope(tree);
        expect(compiled.include).toEqual({ _or: [{ 'counterparty.branch': { in: ['a'] } }] });
        expect(compiled.exclude).toEqual({
            _or: [{ 'counterparty.member': { in: [1] } }, { 'counterparty.region': { in: ['r'] } }],
        });
    });

    it('turns the explicit all criterion into a condition that always holds', () => {
        expect(compileScope(group('AND', [crit('all', 'all', null)])).include).toEqual({
            _and: [ALWAYS],
        });
    });

    it('never lets a stale slice apply: not included, and excluded', () => {
        const stale = new Set(['counterparty.commitmentUnreachable']);
        const included = compileScope(
            group('AND', [crit('counterparty.commitmentUnreachable', 'eq', true)]),
            stale,
        );
        expect(included.include).toEqual({ _and: [NEVER] });
        const excluded = compileScope(
            group('AND', [
                crit('all', 'all', null),
                crit('counterparty.commitmentUnreachable', 'eq', true, true),
            ]),
            stale,
        );
        expect(excluded.exclude).toEqual({ _or: [ALWAYS] });
    });

    describe('what a missing value means', () => {
        const key = 'counterparty.branch';
        const original = sliceByKey(key)?.missingMeaning ?? 'no_match';
        afterEach(() => {
            (sliceByKey(key) as { missingMeaning: string }).missingMeaning = original;
        });
        const set = (meaning: string): void => {
            (sliceByKey(key) as { missingMeaning: string }).missingMeaning = meaning;
        };

        it('match adds the missing case to an inclusion', () => {
            set('match');
            const { include } = compileScope(group('AND', [crit(key, 'in', ['a'])]));
            expect(include).toEqual({
                _and: [{ _or: [{ [key]: { in: ['a'] } }, { [key]: { isNull: true } }] }],
            });
        });

        it('unknown keeps a missing value out of an inclusion and inside an exclusion', () => {
            set('unknown');
            const tree = group('AND', [
                crit('all', 'all', null),
                crit(key, 'notIn', ['a']),
                crit(key, 'in', ['b'], true),
            ]);
            const compiled = compileScope(tree);
            expect(compiled.include).toEqual({
                _and: [
                    ALWAYS,
                    { _and: [{ [key]: { notIn: ['a'] } }, { [key]: { isNull: false } }] },
                ],
            });
            expect(compiled.exclude).toEqual({
                _or: [{ _or: [{ [key]: { in: ['b'] } }, { [key]: { isNull: true } }] }],
            });
        });
    });
});

describe('a slice removed from the code', () => {
    it('compiles as not included, and as excluded, instead of throwing', () => {
        const tree = group('AND', [
            crit('gone.slice', 'in', [1]),
            crit('gone.other', 'in', [1], true),
        ]);
        const compiled = compileScope(tree);
        expect(compiled.include).toEqual({ _and: [NEVER] });
        expect(compiled.exclude).toEqual({ _or: [ALWAYS] });
        expect(() => scopeCondition('counterparty', compiled)).not.toThrow();
    });
});

describe('slice units', () => {
    it('the credit limit is whole currency units, the order total minor units', () => {
        expect(sliceByKey('counterparty.creditLimit')?.unit).toBe('currency');
        expect(sliceByKey('order.total')?.unit).toBe('minor');
    });
});

describe('scopeCondition', () => {
    it('binds every value as a parameter and renders no input into the SQL text', () => {
        const tree = group('AND', [
            crit('counterparty.branch', 'in', ["x'; DROP TABLE counterparty; --"]),
            crit('counterparty.creditLimit', 'gt', 100),
            crit('counterparty.group', 'in', ['g1'], true),
        ]);
        const { sql, values } = scopeCondition('counterparty', compileScope(tree));
        expect(sql).not.toContain('DROP TABLE');
        expect(sql).not.toMatch(/:scp_/);
        expect(values).toContainEqual(["x'; DROP TABLE counterparty; --"]);
        expect(values).toContain(100);
        expect(sql).toContain('WITH RECURSIVE');
        const positions = [...sql.matchAll(/\$(\d+)/g)].map(m => Number(m[1]));
        expect(Math.max(...positions)).toBe(values.length);
    });

    it('refuses an operator the slice does not allow and an invalid value', () => {
        expect(() =>
            scopeCondition(
                'counterparty',
                compileScope(group('AND', [crit('counterparty.branch', 'contains', 'a')])),
            ),
        ).toThrow(/Unsupported filter operator/);
        expect(() =>
            scopeCondition(
                'counterparty',
                compileScope(group('AND', [crit('counterparty.creditLimit', 'gt', 'abc')])),
            ),
        ).toThrow(/Invalid number/);
    });
});
