import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderOverpaidBackfill1791702600000 implements MigrationInterface {
    name = 'OrderOverpaidBackfill1791702600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `INSERT INTO "check_stale_request" ("uuid", "kind", "key")
             VALUES (gen_random_uuid(), 'order-overpaid-backfill', 'v1')
             ON CONFLICT ("kind", "key") DO NOTHING`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "check_stale_request" WHERE "kind" = 'order-overpaid-backfill'`,
        );
    }
}
