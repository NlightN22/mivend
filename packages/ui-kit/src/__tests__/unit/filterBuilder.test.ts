import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    NOT_SPECIFIED_VALUE,
    OPERATORS_BY_TYPE,
    conditionsFromQuery,
    conditionsToQuery,
    describeCondition,
    groupToken,
    groupTokenId,
    groupTokenName,
    referenceColumn,
    isValueComplete,
    operatorLabel,
    operatorsFor,
    sanitizeConditions,
    setConditionsAdjustedHandler,
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '../../components/MvFilterBuilder/filterLogic';

const COLUMNS: FilterColumn[] = [
    { key: 'code', label: 'Order #', type: 'string' },
    { key: 'total', label: 'Total', type: 'number', serverField: 'totalWithTax', scale: 100 },
    { key: 'date', label: 'Date', type: 'date', serverField: 'createdAt' },
    { key: 'paid', label: 'Paid', type: 'boolean' },
    {
        key: 'state',
        label: 'Status',
        type: 'select',
        options: [
            { value: 'A', label: 'Alpha' },
            { value: 'B', label: 'Beta' },
        ],
    },
    { key: 'ref', label: 'Ref', type: 'id' },
    { key: 'owner', label: 'Owner', type: 'select', operators: ['eq'] },
];
const c = (
    columnKey: string,
    operator: FilterCondition['operator'],
    value: FilterCondition['value'] = '',
): FilterCondition => ({
    columnKey,
    operator,
    value,
});
const filterOf = (...conditions: FilterCondition[]): Record<string, unknown> =>
    toVendureFilter(conditions, COLUMNS);

describe('operator tables', () => {
    it.each([
        [
            'string',
            [
                'contains',
                'notContains',
                'eq',
                'notEq',
                'startsWith',
                'endsWith',
                'isNull',
                'notNull',
            ],
        ],
        ['number', ['eq', 'gt', 'gte', 'lt', 'lte', 'between', 'isNull']],
        ['date', ['before', 'after', 'between', 'isNull']],
        ['boolean', ['isTrue', 'isFalse']],
        ['select', ['in', 'notIn']],
        ['id', ['eq', 'notEq', 'isNull', 'notNull']],
    ] as const)('%s offers exactly its operators', (type, operators) => {
        expect(OPERATORS_BY_TYPE[type]).toEqual(operators);
    });

    it('lets a column narrow the operators of its type', () => {
        expect(operatorsFor(COLUMNS[6]!)).toEqual(['eq']);
    });

    it('needs the right value shape per operator', () => {
        expect(isValueComplete('contains', ' ')).toBe(false);
        expect(isValueComplete('isNull', '')).toBe(true);
        expect(isValueComplete('between', ['1', ''])).toBe(false);
        expect(isValueComplete('between', ['1', '2'])).toBe(true);
        expect(isValueComplete('in', [])).toBe(false);
    });
});

describe('conditions to the Vendure filter', () => {
    it('maps string operators, using escaped regex for starts and ends with', () => {
        expect(filterOf(c('code', 'contains', 'a'))).toEqual({ code: { contains: 'a' } });
        expect(filterOf(c('code', 'notContains', 'a'))).toEqual({ code: { notContains: 'a' } });
        expect(filterOf(c('code', 'eq', 'a'))).toEqual({ code: { eq: 'a' } });
        expect(filterOf(c('code', 'notEq', 'a'))).toEqual({ code: { notEq: 'a' } });
        expect(filterOf(c('code', 'startsWith', 'a.b'))).toEqual({ code: { regex: '^a\\.b' } });
        expect(filterOf(c('code', 'endsWith', '1+'))).toEqual({ code: { regex: '1\\+$' } });
        expect(filterOf(c('code', 'isNull'))).toEqual({ code: { isNull: true } });
        expect(filterOf(c('code', 'notNull'))).toEqual({ code: { isNull: false } });
    });

    it('maps number operators, scaling to the stored unit and using the server field', () => {
        expect(filterOf(c('total', 'gte', '12.34'))).toEqual({ totalWithTax: { gte: 1234 } });
        expect(filterOf(c('total', 'between', ['1', '2']))).toEqual({
            totalWithTax: { between: { start: 100, end: 200 } },
        });
        expect(filterOf(c('total', 'isNull'))).toEqual({ totalWithTax: { isNull: true } });
    });

    it('clamps a number beyond the 32-bit column range so the query still runs', () => {
        expect(filterOf(c('total', 'gt', '999999999'))).toEqual({
            totalWithTax: { gt: 2147483647 },
        });
    });

    it('maps date operators on whole local days', () => {
        const day = (iso: string, plus = 0): string =>
            new Date(new Date(`${iso}T00:00:00`).getTime() + plus * 86_400_000).toISOString();
        expect(filterOf(c('date', 'before', '2026-03-05'))).toEqual({
            createdAt: { before: day('2026-03-05') },
        });
        expect(filterOf(c('date', 'after', '2026-03-05'))).toEqual({
            createdAt: { after: day('2026-03-05', 1) },
        });
        expect(filterOf(c('date', 'between', ['2026-03-01', '2026-03-05']))).toEqual({
            createdAt: { between: { start: day('2026-03-01'), end: day('2026-03-05', 1) } },
        });
        expect(filterOf(c('date', 'isNull'))).toEqual({ createdAt: { isNull: true } });
    });

    it('maps boolean, select and id operators', () => {
        expect(filterOf(c('paid', 'isTrue'))).toEqual({ paid: { eq: true } });
        expect(filterOf(c('paid', 'isFalse'))).toEqual({ paid: { eq: false } });
        expect(filterOf(c('state', 'in', ['A', 'B']))).toEqual({ state: { in: ['A', 'B'] } });
        expect(filterOf(c('state', 'notIn', ['A']))).toEqual({ state: { notIn: ['A'] } });
        expect(filterOf(c('owner', 'eq', 'A'))).toEqual({ owner: { eq: 'A' } });
        expect(filterOf(c('ref', 'notNull'))).toEqual({ ref: { isNull: false } });
    });

    it('maps the not-specified value to the empty-string member of the shared list engine', () => {
        const N = NOT_SPECIFIED_VALUE;
        expect(filterOf(c('state', 'in', ['A', N]))).toEqual({ state: { in: ['A', ''] } });
        expect(filterOf(c('state', 'in', [N]))).toEqual({ state: { in: [''] } });
        expect(filterOf(c('state', 'notIn', ['A', N]))).toEqual({ state: { notIn: ['A', ''] } });
        expect(filterOf(c('state', 'notIn', [N]))).toEqual({ state: { notIn: [''] } });
    });

    it('puts a second condition on the same field into _and', () => {
        expect(
            filterOf(c('total', 'gt', '10'), c('total', 'lt', '20'), c('code', 'eq', 'x')),
        ).toEqual({
            totalWithTax: { gt: 1000 },
            code: { eq: 'x' },
            _and: [{ totalWithTax: { lt: 2000 } }],
        });
    });

    it('skips incomplete values, unknown columns and operators the column does not offer', () => {
        expect(
            filterOf(c('code', 'contains', ''), c('nope', 'eq', 'x'), c('owner', 'in', ['A'])),
        ).toEqual({});
    });
});

describe('URL round trip', () => {
    it('round-trips every operator kind including awkward text', () => {
        const conditions = [
            c('code', 'contains', 'a b;c:d,e%f'),
            c('total', 'between', ['1', '2.5']),
            c('state', 'in', ['A', 'B']),
            c('code', 'isNull'),
            c('date', 'after', '2026-03-05'),
        ];
        expect(conditionsFromQuery(conditionsToQuery(conditions), COLUMNS)).toEqual(conditions);
    });

    it('reads an empty string as no conditions and drops garbage parts', () => {
        expect(conditionsFromQuery('', COLUMNS)).toEqual([]);
        expect(
            conditionsFromQuery('%E0%A4%A:eq:x;code:eq:ok;code:bogus:1;total:between:1', COLUMNS),
        ).toEqual([c('code', 'eq', 'ok')]);
    });

    it('sanitizes stored state of the wrong shape', () => {
        expect(sanitizeConditions('x', COLUMNS)).toEqual([]);
        expect(
            sanitizeConditions(
                [c('state', 'in', 'A'), { columnKey: 'code' }, c('paid', 'isTrue', 'junk')],
                COLUMNS,
            ),
        ).toEqual([c('paid', 'isTrue')]);
    });
});

describe('a typed contains kept by an old view or link', () => {
    const entity = referenceColumn({
        key: 'customer',
        label: 'Customer',
        lookup: async () => [],
        contains: false,
    });
    const tokens = referenceColumn({
        key: 'org',
        label: 'Organization',
        lookup: async () => [],
        contains: false,
        tokenValues: true,
    });
    let adjusted = 0;
    beforeEach(() => {
        adjusted = 0;
        setConditionsAdjustedHandler(() => (adjusted += 1));
    });
    afterEach(() => setConditionsAdjustedHandler(null));

    it('becomes is-one-of with the typed text as the one member, from a saved view', () => {
        expect(sanitizeConditions([c('customer', 'contains', 'Acme')], [entity])).toEqual([
            c('customer', 'in', ['Acme']),
        ]);
        expect(adjusted).toBe(1);
    });

    it('becomes is-one-of from a link and survives the round trip', () => {
        const parsed = conditionsFromQuery('customer:contains:Acme%20Ltd', [entity]);
        expect(parsed).toEqual([c('customer', 'in', ['Acme Ltd'])]);
        expect(conditionsFromQuery(conditionsToQuery(parsed), [entity])).toEqual(parsed);
        expect(adjusted).toBe(1);
    });

    it('is removed and reported when it cannot be converted', () => {
        expect(sanitizeConditions([c('org', 'contains', 'Acme')], [tokens])).toEqual([]);
        expect(sanitizeConditions([c('customer', 'contains', ' ')], [entity])).toEqual([]);
        expect(adjusted).toBe(2);
    });

    it('stays silent for a plain text column and for current conditions', () => {
        sanitizeConditions(
            [c('code', 'contains', 'x'), c('customer', 'in', ['A'])],
            [COLUMNS[0]!, entity],
        );
        expect(adjusted).toBe(0);
    });
});

describe('chip text', () => {
    it('reads like the filter it stands for', () => {
        expect(describeCondition(c('total', 'gt', '1000'), COLUMNS[1]!)).toBe('Total > 1000');
        expect(describeCondition(c('total', 'between', ['1', '2']), COLUMNS[1]!)).toBe(
            'Total 1 – 2',
        );
        expect(describeCondition(c('state', 'in', ['A', 'B']), COLUMNS[4]!)).toBe(
            'Status is one of Alpha, Beta',
        );
        expect(describeCondition(c('date', 'before', '2026-03-05'), COLUMNS[2]!)).toBe(
            'Date is before 05.03.2026',
        );
        expect(describeCondition(c('code', 'isNull'), COLUMNS[0]!)).toBe('Order # is empty');
    });
});

describe('reference columns', () => {
    const lookup = async (): Promise<string[]> => [];
    const customer = referenceColumn({ key: 'customer', label: 'Customer', lookup });

    it('offers contains and is-one-of, and is-not-one-of only when the table can exclude', () => {
        expect(operatorsFor(customer)).toEqual(['in', 'contains']);
        expect(
            operatorsFor(referenceColumn({ key: 'c', label: 'C', lookup, exclude: true })),
        ).toEqual(['in', 'notIn', 'contains']);
    });

    it('round-trips picked names through the URL, dropping a not-offered operator', () => {
        const picked: FilterCondition = {
            columnKey: 'customer',
            operator: 'in',
            value: ['Alpha, Inc', 'Beta;Co'],
        };
        const query = conditionsToQuery([picked]);
        expect(conditionsFromQuery(query, [customer])).toEqual([picked]);
        expect(conditionsFromQuery('customer:notIn:A', [customer])).toEqual([]);
        expect(conditionsFromQuery('customer:in:', [customer])).toEqual([]);
    });

    it('sends the picked names as a server in-list and reads them in the chip', () => {
        const picked: FilterCondition = {
            columnKey: 'customer',
            operator: 'in',
            value: ['A', 'B'],
        };
        expect(toVendureFilter([picked], [customer])).toEqual({ customer: { in: ['A', 'B'] } });
        expect(describeCondition(picked, customer)).toBe('Customer is one of A, B');
    });
});

describe('reference group operators', () => {
    const lookup = async (): Promise<string[]> => [];
    const groups = { lookup };
    const product = referenceColumn({
        key: 'product',
        label: 'Product',
        lookup,
        exclude: true,
        groups,
    });
    const customer = referenceColumn({ key: 'customer', label: 'Customer', lookup });

    it('offers in group and not in group only where a group lookup is declared', () => {
        expect(operatorsFor(product)).toEqual(['in', 'notIn', 'inGroup', 'notInGroup', 'contains']);
        expect(operatorsFor(customer)).toEqual(['in', 'contains']);
        expect(operatorsFor(referenceColumn({ key: 'c', label: 'C', lookup, groups }))).toEqual([
            'in',
            'inGroup',
            'contains',
        ]);
        expect(product.groupSuggest).toBe(lookup);
    });

    it('carries the id and the readable path in one token, even when the path holds a colon', () => {
        const token = groupToken('12', 'Pumps: heavy / Industrial');
        expect(groupTokenId(token)).toBe('12');
        expect(groupTokenName(token)).toBe('Pumps: heavy / Industrial');
        expect(groupTokenName('plain')).toBe('plain');
    });

    it('keeps an id that holds a colon or a percent sign intact', () => {
        const token = groupToken('Retail: south 100%', 'Retail: south 100%');
        expect(groupTokenId(token)).toBe('Retail: south 100%');
        expect(groupTokenName(token)).toBe('Retail: south 100%');
    });

    it('round-trips group tokens through the URL and drops group operators of a plain column', () => {
        const picked: FilterCondition = {
            columnKey: 'product',
            operator: 'notInGroup',
            value: [groupToken('1', 'A; B, C'), groupToken('2', 'Tools')],
        };
        const query = conditionsToQuery([picked]);
        expect(conditionsFromQuery(query, [product])).toEqual([picked]);
        expect(conditionsFromQuery(query.replace('product', 'customer'), [customer])).toEqual([]);
        expect(conditionsFromQuery('product:inGroup:', [product])).toEqual([]);
    });

    it('reads a group chip as the path, not the token, and keeps group operators out of a server filter it cannot express', () => {
        const picked: FilterCondition = {
            columnKey: 'product',
            operator: 'inGroup',
            value: [groupToken('1', 'Tools / Saws')],
        };
        expect(describeCondition(picked, product)).toBe('Product in group Tools / Saws');
        expect(toVendureFilter([picked], [customer])).toEqual({});
    });

    it('sends the group ids of picked tokens as the server inGroup/notInGroup lists', () => {
        const inGroup: FilterCondition = {
            columnKey: 'product',
            operator: 'inGroup',
            value: [groupToken('Retail: south', 'Retail: south'), groupToken('2', 'Tools')],
        };
        const notInGroup: FilterCondition = {
            columnKey: 'other',
            operator: 'notInGroup',
            value: [groupToken('3', 'Saws')],
        };
        const other = referenceColumn({
            key: 'other',
            label: 'Other',
            lookup,
            exclude: true,
            groups,
        });
        expect(toVendureFilter([inGroup, notInGroup], [product, other])).toEqual({
            product: { inGroup: ['Retail: south', '2'] },
            other: { notInGroup: ['3'] },
        });
    });

    it('labels the operators through the app translation', () => {
        const ru = (key: string, fallback: string): string =>
            ({ operatorReference_inGroup: 'в группе' })[key] ?? fallback;
        expect(operatorLabel(product, 'inGroup', ru)).toBe('в группе');
        expect(operatorLabel(product, 'notInGroup')).toBe('not in group');
    });
});
