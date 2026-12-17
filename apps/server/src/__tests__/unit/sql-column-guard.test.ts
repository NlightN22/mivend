import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEntityColumns, sourceFiles, type TableColumns } from './sql-column-entities';
import { extractStrings, scanSqlString } from './sql-column-scan';

const ROOT = resolve(__dirname, '../../../../..');
const PLUGINS = join(ROOT, 'packages/plugins');
const ENTITY_ROOTS = [join(PLUGINS), join(ROOT, 'packages/shared/src')];

function violations(files: string[], tables: TableColumns): string[] {
    return files.flatMap(file =>
        extractStrings(readFileSync(file, 'utf8')).flatMap(s =>
            scanSqlString(s.text, tables).map(
                v =>
                    `${relative(ROOT, file)}:${s.line} ${v.alias}.${v.column} is not a column of ${v.table}`,
            ),
        ),
    );
}

describe('raw SQL column guard', () => {
    const all = loadEntityColumns(ENTITY_ROOTS);
    const counterpartyOnly: TableColumns = new Map([['counterparty', all.get('counterparty')!]]);

    it('reads the counterparty columns from the entity', () => {
        expect(all.get('counterparty')).toEqual(
            expect.objectContaining({ has: expect.any(Function) }),
        );
        for (const c of ['id', 'legalName', 'shortName', 'fullName', 'inn']) {
            expect(all.get('counterparty')!.has(c), c).toBe(true);
        }
        expect(all.get('counterparty')!.has('name')).toBe(false);
        for (const t of [
            'partner',
            'partner_counterparty',
            'rebate_program',
            'external_approval_request',
        ]) {
            expect(all.has(t), t).toBe(true);
        }
        expect(all.get('rebate_program')!.has('uuid')).toBe(true);
    });

    it('finds no unknown counterparty column in any plugin or server SQL', () => {
        const files = [
            ...sourceFiles(join(PLUGINS)),
            ...sourceFiles(join(ROOT, 'apps/server/src')),
        ];
        expect(violations(files, counterpartyOnly)).toEqual([]);
    });

    it('finds no unknown column of any entity table in rebate and external-approvals SQL', () => {
        const files = ['rebate', 'external-approvals'].flatMap(p =>
            sourceFiles(join(PLUGINS, p, 'src')),
        );
        expect(violations(files, all)).toEqual([]);
    });

    it('reports an unknown column and accepts a real one', () => {
        const bad = 'SELECT c.name FROM counterparty c JOIN counterparty AS r ON r."id" = c.id';
        const hits = scanSqlString(bad, counterpartyOnly);
        expect(hits).toEqual([{ table: 'counterparty', alias: 'c', column: 'name' }]);
        const good =
            'SELECT c."shortName", "counterparty"."inn" FROM "counterparty" c, "counterparty"';
        expect(scanSqlString(good, counterpartyOnly)).toEqual([]);
        const quoted = scanSqlString(
            'SELECT r."title" FROM "counterparty" AS "r"',
            counterpartyOnly,
        );
        expect(quoted).toEqual([{ table: 'counterparty', alias: 'r', column: 'title' }]);
    });

    it('skips an alias that is also bound to a table without an entity', () => {
        const sql = 'SELECT c.name FROM counterparty c JOIN some_view c ON true';
        expect(scanSqlString(sql, counterpartyOnly)).toEqual([]);
    });

    it('reports the line of the string', () => {
        const strings = extractStrings(
            'const a = 1;\nconst q = `\nSELECT c.name FROM counterparty c`;',
        );
        expect(strings.map(s => s.line)).toContain(2);
    });
});
