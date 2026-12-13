import type { DataSource } from 'typeorm';

// Test helper: gives a partner this person as the individual account owner from today (null clears it).
export async function setOwner(
    dataSource: DataSource,
    partnerId: number | string,
    administratorId: string | null,
): Promise<void> {
    await dataSource.query(`DELETE FROM "partner_owner_assignment" WHERE "partnerId" = $1`, [
        partnerId,
    ]);
    if (administratorId === null || administratorId.trim() === '') return;
    await dataSource.query(
        `INSERT INTO "administrator" ("id", "firstName") VALUES ($1::int, 'Admin ' || $1) ON CONFLICT DO NOTHING`,
        [administratorId],
    );
    await dataSource.query(
        `INSERT INTO "staff_position" ("uuid", "name", "administratorId") VALUES (gen_random_uuid(), 'Admin ' || $1::text, $1::text)
         ON CONFLICT ("administratorId") WHERE "administratorId" IS NOT NULL DO NOTHING`,
        [administratorId],
    );
    await dataSource.query(
        `INSERT INTO "partner_owner_assignment" ("uuid", "partnerId", "positionId", "validFrom")
         SELECT gen_random_uuid(), $1, sp."id", CURRENT_DATE FROM "staff_position" sp WHERE sp."administratorId" = $2`,
        [partnerId, administratorId],
    );
}
