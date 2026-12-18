import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceFiles } from './sql-column-entities';

const ROOT = resolve(__dirname, '../../../../..');
const DELETES =
    /DELETE\s+FROM\s+"?product_scope_version|DROP\s+TABLE\s+"?product_scope_version|ProductScopeVersion\b[^\n]*\.(delete|remove|softRemove|softDelete|clear)\(|(delete|remove)\([^\n]*ProductScopeVersion\b|onDelete:\s*'CASCADE'[^\n]*ProductScope\b|ProductScope\b[^\n]*onDelete:\s*'CASCADE'/i;

// A published or retired version is what pinned rules and frozen plans resolve, so no code path may delete one.
export function deletions(text: string): number[] {
    return text.split('\n').flatMap((line, i) => (DELETES.test(line) ? [i + 1] : []));
}

describe('product scope versions are never deleted', () => {
    it('finds no delete, remove or cascade of a product scope version in plugin or server code', () => {
        const files = [
            ...sourceFiles(join(ROOT, 'packages/plugins')),
            ...sourceFiles(join(ROOT, 'apps/server/src')),
        ].filter(f => !f.includes('/migrations/') && !f.includes('/__tests__/'));
        const found = files.flatMap(file =>
            deletions(readFileSync(file, 'utf8')).map(line => `${relative(ROOT, file)}:${line}`),
        );
        expect(found).toEqual([]);
    });

    it('has no foreign key from the version table in its migration', () => {
        const sql = readFileSync(
            join(ROOT, 'apps/server/src/migrations/1791811300000-product-scope.ts'),
            'utf8',
        );
        expect(sql).not.toMatch(/REFERENCES|ON DELETE/i);
    });

    it('recognises the forbidden shapes', () => {
        expect(deletions('await q(`DELETE FROM "product_scope_version" WHERE 1`)')).toEqual([1]);
        expect(deletions('repo(ctx, ProductScopeVersion).delete({ id })')).toEqual([1]);
        expect(deletions('this.versions(ctx).remove(row)')).toEqual([]);
        expect(deletions('await x.remove(ProductScopeVersion)')).toEqual([1]);
    });
});
