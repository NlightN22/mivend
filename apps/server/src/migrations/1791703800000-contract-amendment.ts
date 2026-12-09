import { MigrationInterface, QueryRunner } from 'typeorm';

// #469: append-only contract amendments; the trigger refuses update and delete.
export class ContractAmendment1791703800000 implements MigrationInterface {
    name = 'ContractAmendment1791703800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_contract_amendment" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "contract_amendment" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "contractId" integer NOT NULL, "effectiveFrom" date NOT NULL, "type" character varying NOT NULL, "beforeValues" jsonb NOT NULL, "afterValues" jsonb NOT NULL, "reason" character varying(1000), "batchUuid" uuid, "createdByAdministratorId" character varying, CONSTRAINT "PK_30454b096706a0362be13a60ea7" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_cf2bea1255d1aaae2dfb645b9e" ON "contract_amendment" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_amendment_number" ON "contract_amendment" ("number")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_contract_amendment_contract" ON "contract_amendment" ("contractId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_amendment_batch_contract" ON "contract_amendment" ("batchUuid", "contractId") WHERE "batchUuid" IS NOT NULL`,
        );
        await queryRunner.query(
            `CREATE FUNCTION contract_amendment_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'contract_amendment is append-only'; END $$`,
        );
        await queryRunner.query(
            `CREATE TRIGGER "contract_amendment_append_only" BEFORE UPDATE OR DELETE ON "contract_amendment" FOR EACH ROW EXECUTE FUNCTION contract_amendment_append_only()`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "contract_amendment"`);
        await queryRunner.query(`DROP FUNCTION contract_amendment_append_only()`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_contract_amendment"`);
    }
}
