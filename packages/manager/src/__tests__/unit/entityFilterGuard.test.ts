import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENTITY_FILTERS, type EntityKey } from '../../api/entityFilterRegistry';
import en from '../../i18n/en/ui';
import ru from '../../i18n/ru/ui';

const ENTITIES = Object.keys(ENTITY_FILTERS) as EntityKey[];
const SRC = join(__dirname, '../..');

function sourceFiles(dir: string, pattern: RegExp): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
            return name === '__tests__' || name === 'generated' ? [] : sourceFiles(path, pattern);
        }
        return pattern.test(name) ? [path] : [];
    });
}

const rel = (file: string): string => file.slice(SRC.length + 1);

describe('guard: the registry is complete', () => {
    it.each(ENTITIES)('%s declares a source, a server field, a label in both languages', e => {
        const spec = ENTITY_FILTERS[e];
        expect(['options', 'lookup', 'enum', 'report']).toContain(spec.source.kind);
        expect(spec.serverField).toBeTruthy();
        expect(spec.fields.length).toBeGreaterThan(0);
        const key = spec.labelKey.replace('ui.', '') as keyof typeof en;
        expect(en[key]).toBeTruthy();
        expect(ru[key]).toBeTruthy();
    });

    it('two entities share a server field only as customer and its group', () => {
        const owners = new Map<string, EntityKey[]>();
        for (const e of ENTITIES) {
            const field = ENTITY_FILTERS[e].serverField;
            owners.set(field, [...(owners.get(field) ?? []), e]);
        }
        const shared = [...owners.values()].filter(list => list.length > 1);
        expect(shared).toEqual([['customer', 'customerGroup']]);
    });

    it('a field name belongs to one entity, except a manager column of either kind', () => {
        const owners = new Map<string, EntityKey[]>();
        for (const e of ENTITIES) {
            for (const f of ENTITY_FILTERS[e].fields) owners.set(f, [...(owners.get(f) ?? []), e]);
        }
        expect([...owners].filter(([, list]) => list.length > 1)).toEqual([]);
    });

    it('the customer manager and the administrator are different sources', () => {
        const manager = ENTITY_FILTERS.customerManager;
        const administrator = ENTITY_FILTERS.administrator;
        if (manager.source.kind !== 'options' || administrator.source.kind !== 'options') {
            throw new Error('both are shared option lists');
        }
        expect(manager.source.options).not.toBe(administrator.source.options);
        expect(manager.serverField).not.toBe(administrator.serverField);
    });
});

describe('guard: registered entities are filtered only through the registry', () => {
    const fields = new Set(ENTITIES.flatMap(e => ENTITY_FILTERS[e].fields));
    const files = sourceFiles(join(SRC, 'components'), /Columns\.ts$|\.vue$/);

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

    it('a column of a registered entity spreads entityFilter and declares no filter source of its own', () => {
        const offenders: string[] = [];
        for (const file of files) {
            const blocks = readFileSync(file, 'utf8')
                .split(/\bfield: '/)
                .slice(1);
            for (const block of blocks) {
                const field = block.slice(0, block.indexOf("'"));
                if (!fields.has(field)) continue;
                const own =
                    /filter(Options|Suggest|GroupSuggest|TokenValues):/.test(block) ||
                    /filterType: '(select|reference)'/.test(block);
                if (own) offenders.push(`${rel(file)}:${field}`);
            }
        }
        expect(offenders).toEqual([]);
    });

    it('an entityFilter or entityColumn call passes no list, lookup or suggest of its own', () => {
        const offenders: string[] = [];
        for (const file of sourceFiles(SRC, /\.(ts|vue)$/)) {
            if (/entityFilters\.ts$/.test(file)) continue;
            const text = readFileSync(file, 'utf8');
            for (const m of text.matchAll(
                /entity(?:Filter|Column)\(\s*'(\w+)'\s*,\s*\{([^}]*)\}/g,
            )) {
                const bad = /\b(lookup|groupsLookup|tokenValues|options)\s*:/.test(m[2]);
                if (bad && m[1] !== 'orderStatus') offenders.push(`${rel(file)}:${m[1]}`);
            }
        }
        expect(offenders).toEqual([]);
    });

    it('only the analytics report adapter brings its own name lookup', () => {
        const users = sourceFiles(SRC, /\.(ts|vue)$/)
            .filter(f => !f.includes('/i18n/'))
            .filter(f => /\breport:\s*\{/.test(readFileSync(f, 'utf8')))
            .map(rel);
        expect(users).toEqual(['api/orderAnalyticsFilter.ts']);
    });

    it('a table built from option-list entities fills them with withEntityOptions', () => {
        const optionEntities = ENTITIES.filter(e => ENTITY_FILTERS[e].source.kind === 'options');
        const usesOptions = (text: string): boolean =>
            [...text.matchAll(/entityFilter\(\s*'(\w+)'/g)].some(m =>
                optionEntities.includes(m[1] as EntityKey),
            );
        const columnModules = files
            .filter(f => f.endsWith('.ts') && usesOptions(readFileSync(f, 'utf8')))
            .map(f => basename(f, '.ts'));
        const offenders: string[] = [];
        for (const file of files.filter(f => f.endsWith('.vue'))) {
            const text = readFileSync(file, 'utf8');
            const buildsOptionColumns =
                usesOptions(text) ||
                (/:columns=|\bcolumns:/.test(text) &&
                    columnModules.some(m => new RegExp(`from '[^']*/${m}'`).test(text)));
            if (buildsOptionColumns && !/withEntity(Column)?Options\(/.test(text)) {
                offenders.push(rel(file));
            }
        }
        expect(offenders).toEqual([]);
    });
});
