import { readFileSync } from 'fs';
import type { SyntheticMessage } from '@mivend/plugin-erp-integration/dist/src/synthetic-inbox';

import { testDbConnection } from '../access/harness/test-database';
import { deliverMessages, type DbTarget } from './inbox-delivery';

interface Request {
    database?: string;
    connection?: Partial<Omit<DbTarget, 'database'>>;
    messages: SyntheticMessage[];
    allowNoop?: boolean;
}

// Reads one JSON request from stdin: the seed scripts and the e2e process deliver through it without protobuf or database dependencies of their own.
async function main(): Promise<void> {
    const request = JSON.parse(readFileSync(0, 'utf8')) as Request;
    const database = request.database ?? process.env.E2E_DB_NAME;
    if (!database) throw new Error('No database named: pass "database" or set E2E_DB_NAME');
    await deliverMessages(
        { ...testDbConnection(), ...request.connection, database },
        request.messages,
        request.allowNoop ?? false,
    );
}

main().then(
    () => process.exit(0),
    error => {
        console.error(error instanceof Error ? error.message : String(error));
        process.exit(1);
    },
);
