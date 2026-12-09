import { createDbClient } from './db-client';

// synchronize cannot add the NOT NULL uuid and number to contract rows that already exist (#469); production
// gets them from migration 1791703600000. Idempotent, so concurrent processes are harmless.
export async function backfillContractIdentity(): Promise<void> {
    if (process.env.NODE_ENV === 'production') return;
    const client = createDbClient();
    await client.connect();
    try {
        const { rows } = await client.query(
            `SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'contract'`,
        );
        if (rows.length === 0) return;
        await client.query(
            `ALTER TABLE contract ADD COLUMN IF NOT EXISTS "uuid" uuid NOT NULL DEFAULT gen_random_uuid()`,
        );
        await client.query(`ALTER TABLE contract ADD COLUMN IF NOT EXISTS "number" varchar`);
        await client.query(
            `UPDATE contract SET "number" = lpad(id::text, 7, '0') WHERE "number" IS NULL`,
        );
        await client.query(`ALTER TABLE contract ALTER COLUMN "number" SET NOT NULL`);
    } finally {
        await client.end();
    }
}
