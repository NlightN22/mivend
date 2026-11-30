import { describe, expect, it } from 'vitest';

import { allocateLines, validateLineTree, type LineDraft } from '../../line-tree';

const line = (over: Partial<LineDraft> & Pick<LineDraft, 'key'>): LineDraft => ({
    parentKey: null,
    kind: 'department',
    subjectId: over.key,
    metric: 'turnover',
    targetAmount: 100,
    proposalAmount: null,
    amount: 100,
    ...over,
});

const tree: LineDraft[] = [
    line({ key: 'dept', amount: 1000 }),
    line({ key: 'head-1', parentKey: 'dept', kind: 'head', amount: 900 }),
    line({ key: 'mgr-a', parentKey: 'head-1', kind: 'manager', amount: 600 }),
    line({ key: 'mgr-b', parentKey: 'head-1', kind: 'manager', amount: 300 }),
    line({ key: 'cust-1', parentKey: 'mgr-a', kind: 'customer', amount: 350 }),
];

describe('validateLineTree', () => {
    it('accepts department, head, manager, customer in depth', () => {
        expect(() => validateLineTree(tree)).not.toThrow();
    });

    it('accepts a sub-department under a department', () => {
        expect(() =>
            validateLineTree([line({ key: 'a' }), line({ key: 'b', parentKey: 'a' })]),
        ).not.toThrow();
    });

    it('accepts a manager directly under a department only in a territory plan', () => {
        const lines = [
            line({ key: 'a' }),
            line({ key: 'b', parentKey: 'a', kind: 'manager' }),
            line({ key: 'c', parentKey: 'b', kind: 'customer' }),
        ];
        expect(() => validateLineTree(lines, { territory: true })).not.toThrow();
        expect(() => validateLineTree(lines)).toThrow(/cannot sit under/);
    });

    it('keeps the other rules in a territory plan', () => {
        expect(() =>
            validateLineTree(
                [line({ key: 'a' }), line({ key: 'b', parentKey: 'a', kind: 'customer' })],
                { territory: true },
            ),
        ).toThrow(/cannot sit under/);
    });

    it.each([
        ['a duplicate key', [line({ key: 'a' }), line({ key: 'a', subjectId: 'x' })], /Duplicate/],
        ['an unknown parent', [line({ key: 'a', parentKey: 'ghost' })], /unknown parent/],
        [
            'a manager at the top',
            [line({ key: 'a', kind: 'manager' })],
            /department line at the top/,
        ],
        [
            'a customer under a department',
            [line({ key: 'a' }), line({ key: 'b', parentKey: 'a', kind: 'customer' })],
            /cannot sit under/,
        ],
        [
            'another metric than the parent',
            [
                line({ key: 'a' }),
                line({ key: 'b', parentKey: 'a', kind: 'head', metric: 'gross-profit' }),
            ],
            /another metric/,
        ],
        [
            'a manager directly under a department',
            [line({ key: 'a' }), line({ key: 'b', parentKey: 'a', kind: 'manager' })],
            /cannot sit under/,
        ],
        [
            'a head under a head',
            [
                line({ key: 'a' }),
                line({ key: 'b', parentKey: 'a', kind: 'head' }),
                line({ key: 'c', parentKey: 'b', kind: 'head' }),
            ],
            /cannot sit under/,
        ],
        ['a head at the top', [line({ key: 'a', kind: 'head' })], /department line at the top/],
        ['a negative amount', [line({ key: 'a', amount: -1 })], /invalid amount/],
        ['a fractional amount', [line({ key: 'a', targetAmount: 1.5 })], /invalid amount/],
        ['a negative proposal', [line({ key: 'a', proposalAmount: -5 })], /invalid proposal/],
        [
            'a repeated sibling',
            [
                line({ key: 'a' }),
                line({ key: 'b', parentKey: 'a', kind: 'head', subjectId: 'm' }),
                line({ key: 'c', parentKey: 'a', kind: 'head', subjectId: 'm' }),
            ],
            /repeats a sibling/,
        ],
        [
            'a cycle',
            [line({ key: 'a', parentKey: 'b' }), line({ key: 'b', parentKey: 'a' })],
            /cycle|department line at the top/,
        ],
    ])('rejects %s', (_name, lines, message) => {
        expect(() => validateLineTree(lines)).toThrow(message);
    });
});

describe('allocateLines', () => {
    it('shows the allocated sum and the unallocated remainder per line', () => {
        const result = allocateLines(tree);
        expect(result.get('dept')).toEqual({ allocated: 900, remainder: 100 });
        expect(result.get('head-1')).toEqual({ allocated: 900, remainder: 0 });
        expect(result.get('mgr-a')).toEqual({ allocated: 350, remainder: 250 });
        expect(result.get('cust-1')).toEqual({ allocated: 0, remainder: 350 });
    });

    it('reports a negative remainder when the children exceed the line', () => {
        const over = [
            line({ key: 'dept', amount: 100 }),
            line({ key: 'm', parentKey: 'dept', kind: 'head', amount: 70 }),
            line({ key: 'n', parentKey: 'dept', kind: 'head', amount: 70, subjectId: 'n' }),
        ];
        expect(allocateLines(over).get('dept')).toEqual({ allocated: 140, remainder: -40 });
    });
});
