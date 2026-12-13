import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../../../../..');
const REPLACEMENT = 'partnerOwnerSql() from packages/shared/src/partner-owner-sql.ts';

// The partner has no owner column (#471 P3.3); SQL, aliases and entity selects of it must use the derived owner.
const FORBIDDEN: Array<{ name: string; pattern: RegExp }> = [
    { name: 'quoted SQL column', pattern: /"responsibleAdministratorId"/ },
    {
        name: 'partner alias or table next to the column',
        pattern: /\b(?:p|pp|fp|x|partner)\."?responsibleAdministratorId/,
    },
    { name: 'entity select or where', pattern: /\bresponsibleAdministratorId:\s*(?:true|In\()/ },
];

export function ownerColumnHits(file: string, source: string): string[] {
    const hits: string[] = [];
    source.split('\n').forEach((line, i) => {
        for (const { name, pattern } of FORBIDDEN) {
            if (pattern.test(line)) {
                hits.push(
                    `${file}:${i + 1} (${name}): use ${REPLACEMENT} instead of the owner column`,
                );
            }
        }
    });
    return hits;
}

function walk(dir: string, out: string[]): string[] {
    for (const name of readdirSync(dir)) {
        if (['node_modules', 'dist', '__tests__', 'migrations'].includes(name)) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) out.push(full);
    }
    return out;
}

describe('partner owner column guard', () => {
    it('finds no use of the removed partner owner column in source', () => {
        const files = [
            ...walk(join(ROOT, 'packages'), []),
            ...walk(join(ROOT, 'apps/server/src'), []),
        ];
        const hits = files.flatMap(f =>
            ownerColumnHits(relative(ROOT, f), readFileSync(f, 'utf8')),
        );
        expect(hits).toEqual([]);
    });

    it('catches the shapes it guards against and names the replacement', () => {
        const planted = [
            'const a = `SELECT p."responsibleAdministratorId" FROM "partner" p`;',
            'const b = `WHERE partner."responsibleAdministratorId" = $1`;',
            'const c = `FROM "partner" WHERE "responsibleAdministratorId" IS NULL`;',
            'repo.find({ select: { id: true, responsibleAdministratorId: true } });',
            "qb.andWhere('pp.responsibleAdministratorId = :id');",
        ];
        for (const line of planted) {
            const hits = ownerColumnHits('planted.ts', line);
            expect(hits.length, line).toBeGreaterThan(0);
            expect(hits[0]).toContain('packages/shared/src/partner-owner-sql.ts');
        }
        expect(ownerColumnHits('ok.ts', 'responsibleAdministratorId: string | null;')).toEqual([]);
        expect(ownerColumnHits('ok.ts', 'row.responsibleAdministratorId')).toEqual([]);
    });
});
