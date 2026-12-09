import { MigrationInterface, QueryRunner } from 'typeorm';

// #469: contract commitments (target or enforced volume/amount); additive.
export class ContractCommitment1791803800000 implements MigrationInterface {
    name = 'ContractCommitment1791803800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_contract_commitment" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "contract_commitment" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "contractId" integer NOT NULL, "kind" character varying NOT NULL, "scope" character varying NOT NULL, "brandManufacturerId" character varying, "productCategoryId" character varying, "target" numeric(18,3) NOT NULL, "mode" character varying NOT NULL, "validFrom" date, "validTo" date, "isActive" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_376976443a0b36467f17ff80e30" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_658360dd87c7530a8e9f01f887" ON "contract_commitment" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_commitment_number" ON "contract_commitment" ("number")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_contract_commitment_contract" ON "contract_commitment" ("contractId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "contract_commitment"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_contract_commitment"`);
    }
}
