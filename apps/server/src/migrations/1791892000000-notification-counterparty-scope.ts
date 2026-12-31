import { MigrationInterface, QueryRunner } from 'typeorm';

// #276: a payment reconciliation notice is visible only to administrators who see its counterparty.
export class NotificationCounterpartyScope1791892000000 implements MigrationInterface {
    name = 'NotificationCounterpartyScope1791892000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "notification" ADD "counterpartyId" character varying`,
        );
        await queryRunner.query(`UPDATE "notification" n SET "counterpartyId" = p."counterpartyId"::text
            FROM "proforma_invoice" p
            WHERE n."sourceType" = 'payment-reconciliation' AND p.id::text = split_part(n."sourceId", ':', 2)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "notification" DROP COLUMN "counterpartyId"`);
    }
}
