import { MigrationInterface, QueryRunner } from 'typeorm';

// #471 P3.2 package A: the derived territory view joins the partner link by counterparty and start day; index only.
export class PartnerCounterpartyStartIndex1791805900000 implements MigrationInterface {
    name = 'PartnerCounterpartyStartIndex1791805900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_counterparty_start" ON "partner_counterparty" ("counterpartyId", "validFrom")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_partner_counterparty_start"`);
    }
}
