import { describe, expect, it } from 'vitest';
import { ENTITY_FILTERS, type EntityKey } from '../../api/entityFilterRegistry';
import {
    ENTITY_TAG,
    entityColumn,
    entityFilter,
    entityOperators,
    withEntityOptions,
    type ColumnEntity,
    type TableEntity,
} from '../../api/entityFilters';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';

const ENTITIES = Object.keys(ENTITY_FILTERS) as EntityKey[];
const report = { lookup: async (): Promise<string[]> => [], groupsLookup: async () => [] };
const kindOf = (e: EntityKey): string => ENTITY_FILTERS[e].source.kind;
const TABLE = ENTITIES.filter(
    (e): e is TableEntity => !['product', 'manufacturer', 'warehouse'].includes(e),
);
const COLUMN = ENTITIES.filter((e): e is ColumnEntity => e !== 'customerGroup');

describe('entity filter registry', () => {
    it('registers the standard entities', () => {
        expect([...ENTITIES].sort()).toEqual(
            [
                'administrator',
                'brand',
                'branch',
                'customer',
                'customerGroup',
                'customerManager',
                'department',
                'manufacturer',
                'orderStatus',
                'organization',
                'organizationByErpId',
                'organizationByName',
                'partner',
                'product',
                'salesChannel',
                'territory',
                'territoryAssignee',
                'territoryHead',
                'tradingPoint',
                'warehouse',
            ].sort(),
        );
    });

    it.each(TABLE.filter(e => e !== 'customerGroup'))(
        '%s table filter offers is one of / is not one of',
        e => {
            expect(entityFilter(e).filterOperators?.slice(0, 2)).toEqual(['in', 'notIn']);
        },
    );

    it('a table filter takes its picker kind and source from the registry', () => {
        for (const e of TABLE) {
            const filter = entityFilter(e);
            expect(filter.filterType).toBe(kindOf(e) === 'lookup' ? 'reference' : 'select');
            expect(Boolean(filter.filterSuggest)).toBe(kindOf(e) === 'lookup');
            expect(filter[ENTITY_TAG]).toBe(e);
        }
    });

    it('offers group operators only for an entity with groups and a groups lookup', () => {
        expect(ENTITIES.filter(e => ENTITY_FILTERS[e].groups).sort()).toEqual([
            'customer',
            'customerGroup',
            'manufacturer',
            'product',
        ]);
        expect(entityFilter('customer').filterOperators).toEqual([
            'in',
            'notIn',
            'inGroup',
            'notInGroup',
        ]);
        expect(entityFilter('tradingPoint').filterOperators).toEqual(['in', 'notIn']);
        for (const e of COLUMN) {
            expect(entityColumn(e, { report }).operators).toEqual(
                ENTITY_FILTERS[e].groups
                    ? ['in', 'notIn', 'inGroup', 'notInGroup']
                    : ['in', 'notIn'],
            );
        }
        expect(entityColumn('customer', { report: { lookup: report.lookup } }).operators).toEqual([
            'in',
            'notIn',
        ]);
    });

    it('the customer group filter is the group operators of the customer name field', () => {
        const filter = entityFilter('customerGroup');
        expect(filter).toMatchObject({
            filterType: 'reference',
            filterOperators: ['inGroup', 'notInGroup'],
            filterField: 'shortName',
            filterTokenValues: true,
        });
        expect(filter.filterSuggest).toBeTypeOf('function');
        expect(filter.filterGroupSuggest).toBeTypeOf('function');
    });

    it.each([
        ['territory', 'territory'],
        ['brand', 'brand'],
    ] as const)('the %s filter is a bounded name lookup carrying the id', (entity, field) => {
        const filter = entityFilter(entity, { serverField: field });
        expect(filter).toMatchObject({
            filterType: 'reference',
            filterField: field,
            filterOperators: ['in', 'notIn'],
            filterTokenValues: true,
        });
        expect(filter.filterSuggest).toBeTypeOf('function');
        expect(filter.filterNullable).toBeUndefined();
    });

    it('takes nullability from the registry, a label key, or an explicit opt-out', () => {
        expect(entityFilter('branch').filterNullable).toBe(true);
        expect(entityFilter('customer').filterNullable).toBeUndefined();
        expect(
            entityFilter('customer', { nullableLabelKey: 'nullableAllCustomers' }),
        ).toMatchObject({ filterNullable: true, filterNullableLabelKey: 'nullableAllCustomers' });
        expect(entityFilter('branch', { nullable: false }).filterNullable).toBeUndefined();
    });

    it('keeps the list-specific server field', () => {
        expect(entityFilter('branch', { serverField: 'branchId' }).filterField).toBe('branchId');
        expect(entityColumn('branch', { serverField: 'branchId' }).serverField).toBe('branchId');
    });

    it('entityOperators never offers groups to an entity without them', () => {
        expect(entityOperators('branch', true)).toEqual(['in', 'notIn']);
    });

    it('withEntityOptions leaves lookup and enum columns alone', () => {
        const columns = [
            { field: 'customer', header: '', ...entityFilter('customer') },
            { field: 'state', header: '', ...entityFilter('orderStatus', { options: [] }) },
        ] as AdvancedDataTableColumn[];
        expect(withEntityOptions(columns)).toEqual(columns);
    });
});
