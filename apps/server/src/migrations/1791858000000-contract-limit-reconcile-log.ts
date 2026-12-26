import { MigrationInterface, QueryRunner } from 'typeorm';

// #352: the journal of limits and terms restored in the ERP after it changed them.
export class ContractLimitReconcileLog1791858000000 implements MigrationInterface {
    name = 'ContractLimitReconcileLog1791858000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "contract_limit_reconcile_log" ("id" SERIAL NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "runId" uuid NOT NULL, "contractId" integer NOT NULL, "contractUuid" uuid NOT NULL, "intendedVersion" integer NOT NULL, "observedLimit" character varying, "observedDebtDays" integer, "restoredLimit" character varying, "restoredDebtDays" integer, "sentVersion" integer NOT NULL, CONSTRAINT "PK_contract_limit_reconcile_log" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_contract_limit_reconcile_log_contract" ON "contract_limit_reconcile_log" ("contractId", "createdAt")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "contract_limit_reconcile_log"`);
    }
}
