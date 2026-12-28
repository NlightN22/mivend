import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { preBootstrapConfig } from '@vendure/core/dist/bootstrap';

let expected: { table: string; kind: string; name: string }[];
let migrations: string;

// A plain substring: migrations build names in loops and pair lists, so a stricter pattern misses real creations.
// A name that only appears in a DROP is caught by the real-Postgres migrations-match-entities test.
const creates = (name: string): boolean => migrations.includes(name);

beforeAll(async () => {
    vi.stubEnv('INSTANCE_TYPE', 'central');
    vi.stubEnv('INSTANCE_NUMBER_CODE', '001');
    const { config } = await import('../../vendure-config');
    const prepared = await preBootstrapConfig(config);
    const entities = prepared.dbConnectionOptions.entities as DataSourceOptions['entities'];
    const source = new DataSource({ type: 'postgres', entities });
    await (source as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
    expected = source.entityMetadatas.flatMap(meta => [
        ...meta.indices.map(i => ({
            table: meta.tableName,
            kind: 'index',
            name: i.name as string,
        })),
        ...meta.checks.map(c => ({ table: meta.tableName, kind: 'check', name: c.name as string })),
    ]);
    const dir = resolve(__dirname, '../../migrations');
    const plugins = resolve(__dirname, '../../../../../packages/plugins');
    const helpers = readdirSync(plugins).flatMap(name => {
        const src = resolve(plugins, name, 'src');
        return existsSync(src)
            ? readdirSync(src)
                  .filter(f => f.endsWith('migration-sql.ts'))
                  .map(f => resolve(src, f))
            : [];
    });
    const files = [
        ...readdirSync(dir, { recursive: true, encoding: 'utf8' })
            .filter(f => f.endsWith('.ts'))
            .map(f => resolve(dir, f)),
        ...helpers,
    ];
    migrations = files.map(f => readFileSync(f, 'utf8')).join('\n');
}, 60_000);

afterAll(() => {
    vi.unstubAllEnvs();
});

describe('entity index and check names are created by a migration', () => {
    it('lists them', () => {
        expect(expected.length).toBeGreaterThan(100);
    });

    it('every expected name appears in the migrations', () => {
        const missing = expected.filter(e => !creates(e.name));
        expect(missing.map(e => `${e.table} ${e.kind} ${e.name}`)).toEqual([]);
    });
});
