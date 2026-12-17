import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// #484: the contracts a rebate agreement is signed against; additive, no data.
export class RebateAgreementContract1791810800000 implements MigrationInterface {
    name = 'RebateAgreementContract1791810800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `CREATE TABLE "rebate_agreement_contract" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "agreementUuid" uuid NOT NULL, "contractId" integer NOT NULL, CONSTRAINT "PK_rebate_agreement_contract" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_a6f64e8dcbe5faa34aa155214e" ON "rebate_agreement_contract" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_agreement_contract_pair" ON "rebate_agreement_contract" ("agreementUuid", "contractId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "rebate_agreement_contract"`);
    }
}
