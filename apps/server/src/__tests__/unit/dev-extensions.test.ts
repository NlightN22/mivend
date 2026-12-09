import { afterEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
const client = {
    connect: vi.fn(async () => undefined),
    query: vi.fn(async (sql: string) => void calls.push(sql)),
    end: vi.fn(async () => undefined),
};
vi.mock('../../db-client', () => ({ createDbClient: () => client }));

import { NUMBERING_SEQUENCE_NAMES } from '@mivend/plugin-numbering';
import { installDevExtensions } from '../../dev-extensions';

afterEach(() => {
    calls.length = 0;
    vi.unstubAllEnvs();
});

describe('installDevExtensions', () => {
    it('creates the extension between taking and releasing an advisory lock', async () => {
        await installDevExtensions();
        expect(calls).toEqual([
            "SELECT pg_advisory_lock(hashtext('mivend-dev-extensions'))",
            'CREATE EXTENSION IF NOT EXISTS btree_gist',
            ...[...new Set(Object.values(NUMBERING_SEQUENCE_NAMES))].map(
                name => `CREATE SEQUENCE IF NOT EXISTS "${name}" START 1`,
            ),
            "SELECT pg_advisory_unlock(hashtext('mivend-dev-extensions'))",
        ]);
        expect(client.end).toHaveBeenCalled();
    });

    it('releases the lock and the connection when the creation fails', async () => {
        client.query.mockImplementationOnce(async (sql: string) => void calls.push(sql));
        client.query.mockImplementationOnce(async () => {
            throw new Error('boom');
        });
        await expect(installDevExtensions()).rejects.toThrow('boom');
        expect(calls[calls.length - 1]).toContain('pg_advisory_unlock');
        expect(client.end).toHaveBeenCalled();
    });

    it('does nothing in production', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        await installDevExtensions();
        expect(calls).toEqual([]);
    });
});
