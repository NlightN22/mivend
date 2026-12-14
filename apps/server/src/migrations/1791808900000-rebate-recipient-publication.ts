import { MigrationInterface, QueryRunner } from 'typeorm';

const RECIPIENT_TABLES = ['rebate_agreement', 'rebate_program_participation'];
const PUBLISHABLE_TABLES = ['rebate_program', 'rebate_program_participation'];

export class RebateRecipientPublication1791808900000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of RECIPIENT_TABLES) {
            await queryRunner.query(`ALTER TABLE ${table} ADD "recipientCounterpartyId" integer`);
            // Only a partner with exactly one counterparty today has an unambiguous recipient.
            await queryRunner.query(
                `UPDATE ${table} t SET "recipientCounterpartyId" = sole.id FROM (
                     SELECT p.uuid, min(pc."counterpartyId") AS id
                       FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
                      WHERE pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)
                      GROUP BY p.uuid HAVING count(DISTINCT pc."counterpartyId") = 1
                 ) sole WHERE sole.uuid = t."partnerUuid"`,
            );
        }
        for (const table of PUBLISHABLE_TABLES) {
            await queryRunner.query(
                `ALTER TABLE ${table} ADD "publishedToClient" boolean NOT NULL DEFAULT false`,
            );
        }
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of PUBLISHABLE_TABLES) {
            await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN "publishedToClient"`);
        }
        for (const table of RECIPIENT_TABLES) {
            await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN "recipientCounterpartyId"`);
        }
    }
}
