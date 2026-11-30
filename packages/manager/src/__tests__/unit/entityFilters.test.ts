import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENTITY_FILTERS, type EntityKey } from '../../api/entityFilterRegistry';
import { entityColumn, entityFilter, entityOperators } from '../../api/entityFilters';

const ENTITIES = Object.keys(ENTITY_FILTERS) as EntityKey[];
const lookup = async (): Promise<string[]> => [];

describe('entity filter registry', () => {
    it('registers the standard entities', () => {
        expect(ENTITIES.sort()).toEqual(
            [
                'branch',
                'customer',
                'customerManager',
                'department',
                'manufacturer',
                'orderManager',
                'orderStatus',
                'organization',
                'product',
                'salesChannel',
                'tradingPoint',
                'warehouse',
            ].sort(),
        );
    });

    it.each(ENTITIES)('%s offers is one of / is not one of on both pickers', entity => {
        expect(entityOperators(entity)).toEqual(['in', 'notIn']);
        expect(entityFilter(entity, { lookup }).filterOperators).toEqual(['in', 'notIn']);
        expect(entityFilter(entity, { options: [] }).filterOperators).toEqual(['in', 'notIn']);
        expect(entityColumn(entity, { lookup }).operators).toEqual(['in', 'notIn']);
        expect(entityColumn(entity, { options: [] }).operators).toEqual(['in', 'notIn']);
    });

    it('offers group operators only for an entity with groups and a groups lookup', () => {
        const withGroups = ENTITIES.filter(e => ENTITY_FILTERS[e].groups);
        expect(withGroups.sort()).toEqual(['customer', 'manufacturer', 'product']);
        for (const entity of ENTITIES) {
            const column = entityColumn(entity, { lookup, groupsLookup: lookup });
            expect(column.operators).toEqual(
                ENTITY_FILTERS[entity].groups
                    ? ['in', 'notIn', 'inGroup', 'notInGroup']
                    : ['in', 'notIn'],
            );
        }
        expect(entityColumn('customer', { lookup }).operators).toEqual(['in', 'notIn']);
    });

    it('picks the reference picker for a lookup and the select picker for a list', () => {
        expect(entityFilter('customer', { lookup }).filterType).toBe('reference');
        expect(entityFilter('branch', { options: [] }).filterType).toBe('select');
        expect(entityColumn('customer', { lookup }).type).toBe('reference');
        expect(entityColumn('branch', { options: [] }).type).toBe('select');
    });

    it('takes nullability from the registry, a label key, or an explicit opt-out', () => {
        expect(entityFilter('branch', { options: [] }).filterNullable).toBe(true);
        expect(entityFilter('customer', { lookup }).filterNullable).toBeUndefined();
        expect(
            entityFilter('customer', { lookup, nullableLabelKey: 'nullableAllCustomers' }),
        ).toMatchObject({ filterNullable: true, filterNullableLabelKey: 'nullableAllCustomers' });
        expect(
            entityFilter('branch', { options: [], nullable: false }).filterNullable,
        ).toBeUndefined();
    });

    it('keeps the list-specific server field', () => {
        expect(entityFilter('branch', { options: [], serverField: 'branchId' }).filterField).toBe(
            'branchId',
        );
    });
});

function columnFiles(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' ? [] : columnFiles(path);
        return /Columns\.ts$|\.vue$/.test(name) ? [path] : [];
    });
}

describe('guard: registered entities are filtered only through the registry', () => {
    const fields = new Set(ENTITIES.flatMap(e => ENTITY_FILTERS[e].fields));
    const files = columnFiles(join(__dirname, '../../components'));

    it('finds the column files', () => {
        expect(files.length).toBeGreaterThan(10);
        for (const name of [
            'TeamDirectoryTable',
            'UsersDataTable',
            'VisibilityGrantsDataTable',
            'PendingErpUsersDataTable',
            'CustomerDocumentsDataTable',
        ]) {
            expect(files.some(f => f.endsWith(`/${name}.vue`))).toBe(true);
        }
    });

    it('a column of a registered entity with a picker filter spreads entityFilter', () => {
        const offenders: string[] = [];
        for (const file of files) {
            const blocks = readFileSync(file, 'utf8')
                .split(/\bfield: '/)
                .slice(1);
            for (const block of blocks) {
                const field = block.slice(0, block.indexOf("'"));
                const picker = /filterType: '(select|reference)'/.test(block);
                if (fields.has(field) && picker && !block.includes('...entityFilter(')) {
                    offenders.push(`${file.split('/components/')[1]}:${field}`);
                }
            }
        }
        expect(offenders).toEqual([]);
    });
});
