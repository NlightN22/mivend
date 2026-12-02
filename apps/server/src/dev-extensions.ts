import { createDbClient } from './db-client';

// The server and the workers boot at once on a fresh database; the advisory lock keeps CREATE EXTENSION from racing.
const DEV_EXTENSIONS_LOCK = "hashtext('mivend-dev-extensions')";

// synchronize cannot create extensions; production gets btree_gist from migration 1791619000000 (#446).
export async function installDevExtensions(): Promise<void> {
    if (process.env.NODE_ENV === 'production') return;
    const client = createDbClient();
    await client.connect();
    try {
        await client.query(`SELECT pg_advisory_lock(${DEV_EXTENSIONS_LOCK})`);
        try {
            await client.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
        } finally {
            await client.query(`SELECT pg_advisory_unlock(${DEV_EXTENSIONS_LOCK})`);
        }
    } finally {
        await client.end();
    }
}
