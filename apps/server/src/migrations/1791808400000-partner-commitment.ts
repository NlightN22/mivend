import { MigrationInterface, QueryRunner } from 'typeorm';

// #498: partner commitments and their distribution tree; additive.
export class PartnerCommitment1791808400000 implements MigrationInterface {
    name = 'PartnerCommitment1791808400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_partner_commitment" START 1`,
        );
        await queryRunner.query(
            `ALTER TABLE "contract_commitment" ADD "partnerCommitmentId" integer`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner_commitment" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "number" character varying NOT NULL, "partnerId" integer NOT NULL, "kind" character varying NOT NULL, "scope" character varying NOT NULL, "brandManufacturerId" character varying, "productCategoryId" character varying, "currency" character varying, "target" numeric(18,3) NOT NULL, "mode" character varying NOT NULL, "validFrom" date NOT NULL, "validTo" date NOT NULL, "status" character varying NOT NULL DEFAULT 'draft', "version" integer NOT NULL DEFAULT '1', "id" SERIAL NOT NULL, CONSTRAINT "PK_fe84bcbdcd78cbf828a2a3b4980" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_0c6943dedadb5fcf340bd1891e" ON "partner_commitment" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_commitment_number" ON "partner_commitment" ("number")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_commitment_partner" ON "partner_commitment" ("partnerId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner_commitment_part" ("id" SERIAL NOT NULL, "partnerCommitmentId" integer NOT NULL, "parentPartId" integer, "counterpartyId" integer NOT NULL, "contractId" integer, "scope" character varying NOT NULL, "brandManufacturerId" character varying, "productCategoryId" character varying, "target" numeric(18,3) NOT NULL, "validFrom" date, "validTo" date, "contractCommitmentId" integer, CONSTRAINT "PK_2fe582bf64faf8d068b88db1565" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_commitment_part_commitment" ON "partner_commitment_part" ("partnerCommitmentId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_commitment_part_contract_commitment" ON "partner_commitment_part" ("contractCommitmentId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "partner_commitment_part"`);
        await queryRunner.query(`DROP TABLE "partner_commitment"`);
        await queryRunner.query(
            `ALTER TABLE "contract_commitment" DROP COLUMN "partnerCommitmentId"`,
        );
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_partner_commitment"`);
    }
}
