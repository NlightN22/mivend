import { NUMBERING_SEQUENCE_NAMES } from '@mivend/plugin-numbering';
import { createDbClient } from './db-client';

// The server and the workers boot at once on a fresh database; the advisory lock keeps CREATE EXTENSION from racing.
const DEV_EXTENSIONS_LOCK = "hashtext('mivend-dev-extensions')";

// synchronize creates neither extensions nor number sequences; production gets them from migrations (btree_gist 1791619000000, #446).
export async function installDevExtensions(): Promise<void> {
    if (process.env.NODE_ENV === 'production') return;
    const client = createDbClient();
    await client.connect();
    try {
        await client.query(`SELECT pg_advisory_lock(${DEV_EXTENSIONS_LOCK})`);
        try {
            await client.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
            for (const name of new Set(Object.values(NUMBERING_SEQUENCE_NAMES))) {
                await client.query(`CREATE SEQUENCE IF NOT EXISTS "${name}" START 1`);
            }
        } finally {
            await client.query(`SELECT pg_advisory_unlock(${DEV_EXTENSIONS_LOCK})`);
        }
    } finally {
        await client.end();
    }
}
