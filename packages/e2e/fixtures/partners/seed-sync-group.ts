import { execFileSync } from 'node:child_process';

import { SYNC_EMPTY_GROUP } from '../seed-partners';

const LITERAL = (value: string): string => `'${value.replace(/'/g, "''")}'`;

// The counterparty group stream is Kafka-only (no seed gateway path), so the throwaway e2e database gets the row directly.
export function seedSyncEmptyGroup(): void {
    const database = process.env.E2E_DB_NAME;
    if (!database || /staging/.test(database))
        throw new Error('The sync group is seeded only into the throwaway E2E_DB_NAME database');
    const sql = `INSERT INTO counterparty_group_erp ("erpId", "name") VALUES (${LITERAL(SYNC_EMPTY_GROUP.erpId)}, ${LITERAL(SYNC_EMPTY_GROUP.name)}) ON CONFLICT ("erpId") DO NOTHING;`;
    execFileSync(
        'docker',
        [
            'exec',
            '-i',
            'docker-postgres-central-1',
            'psql',
            '-U',
            'postgres',
            '-d',
            database,
            '-v',
            'ON_ERROR_STOP=1',
            '-q',
        ],
        { input: sql, encoding: 'utf8' },
    );
}
