import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../../../../..');
const LEGACY = [
    /(?<![A-Za-z_])territory_member(?![A-Za-z_])/,
    /partner_territory_backfill_log|PartnerTerritoryBackfillLog|partner-territory-backfill-log/,
    /(?<!partner-)territory-member\.entity|['"]TerritoryMember['"]|\bnew TerritoryMember\(|typeof TerritoryMember\b|,\s*TerritoryMember\)/,
];
const ALLOWED = (file: string): boolean =>
    file.includes('/migrations/') ||
    file.endsWith('.migration.int.test.ts') ||
    file.endsWith('territory-member-table-guard.test.ts');

// The legacy counterparty table territory_member is gone from the code (#555); partners carry the membership.
export function legacyTableHits(file: string, source: string): string[] {
    if (ALLOWED(file)) return [];
    return source
        .split('\n')
        .flatMap((line, i) =>
            LEGACY.some(pattern => pattern.test(line))
                ? [
                      `${file}:${i + 1}: use partner_territory_member (partner based); the legacy table and its entities are dropped`,
                  ]
                : [],
        );
}

function walk(dir: string, out: string[]): string[] {
    for (const name of readdirSync(dir)) {
        if (['node_modules', 'dist', 'generated', '.access-test'].includes(name)) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (name.endsWith('.ts') || name.endsWith('.mjs')) out.push(full);
    }
    return out;
}

describe('territory_member table guard', () => {
    it('finds no read or write of the legacy table outside migrations', () => {
        const files = [
            ...walk(join(ROOT, 'packages'), []),
            ...walk(join(ROOT, 'apps/server/src'), []),
        ];
        const hits = files.flatMap(f =>
            legacyTableHits(relative(ROOT, f), readFileSync(f, 'utf8')),
        );
        expect(hits).toEqual([]);
    });

    it('catches the entity names too and leaves the partner table and index names alone', () => {
        const bad = 'const q = `SELECT 1 FROM territory_member m JOIN "territory_member" t`;';
        expect(legacyTableHits('a.ts', bad)).toHaveLength(1);
        expect(legacyTableHits('a.ts', 'FROM "partner_territory_member"')).toEqual([]);
        expect(legacyTableHits('a.ts', "@Index('IDX_territory_member_open')")).toEqual([]);
        expect(
            legacyTableHits('a.ts', 'import { TerritoryMember } from "./territory-member.entity"'),
        ).toHaveLength(1);
        expect(legacyTableHits('a.ts', "register('TerritoryMember', f)")).toHaveLength(1);
        expect(
            legacyTableHits('a.ts', 'type TerritoryMemberList = PartnerTerritoryMember'),
        ).toEqual([]);
        expect(legacyTableHits('x/migrations/1-a.ts', bad)).toEqual([]);
    });
});
