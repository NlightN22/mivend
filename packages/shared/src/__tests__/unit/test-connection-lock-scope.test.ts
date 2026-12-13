import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';

import { createTestConnection, scopedLockKey } from '../../testing/transactional-test-connection';

function connectionOver(lockScope?: string): {
    query: ReturnType<typeof vi.fn>;
    run: (sql: string, p: unknown[]) => unknown;
} {
    const query = vi.fn(async () => []);
    const dataSource = { manager: { query }, hasMetadata: () => false } as unknown as DataSource;
    const repo = createTestConnection(dataSource, { lockScope }).getRepository(
        {} as never,
        'Channel',
    ) as unknown as {
        query: (sql: string, p: unknown[]) => unknown;
    };
    return { query, run: repo.query };
}

describe('test connection lock scope', () => {
    it('prefixes single and listed advisory lock keys with the scope', () => {
        const { query, run } = connectionOver('schema_a');
        run('select pg_advisory_xact_lock(hashtextextended($1, 0))', ['partner-unlink:1']);
        run(
            'select pg_advisory_xact_lock(h) from (select hashtextextended(k, 0) h from unnest($1::text[]) k) s',
            [['a', 'b']],
        );
        expect(query.mock.calls[0][1]).toEqual([scopedLockKey('schema_a', 'partner-unlink:1')]);
        expect(query.mock.calls[1][1]).toEqual([
            [scopedLockKey('schema_a', 'a'), scopedLockKey('schema_a', 'b')],
        ]);
    });

    it('leaves other statements and an unscoped connection untouched', () => {
        const scoped = connectionOver('schema_a');
        scoped.run('select 1 where $1', ['x']);
        expect(scoped.query.mock.calls[0][1]).toEqual(['x']);
        const plain = connectionOver();
        plain.run('select pg_advisory_xact_lock(hashtextextended($1, 0))', ['k']);
        expect(plain.query.mock.calls[0][1]).toEqual(['k']);
    });
});
