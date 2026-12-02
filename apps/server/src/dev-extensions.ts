import { createDbClient } from './db-client';

// synchronize cannot create extensions; production gets btree_gist from migration 1791618800000 (#446).
export async function installDevExtensions(): Promise<void> {
    if (process.env.NODE_ENV === 'production') return;
    const client = createDbClient();
    await client.connect();
    try {
        await client.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
    } finally {
        await client.end();
    }
}
