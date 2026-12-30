import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractDocument1791875000000 implements MigrationInterface {
    name = 'ContractDocument1791875000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_contract_document" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "contract_document" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "id" SERIAL NOT NULL,
                "uuid" uuid NOT NULL,
                "contractId" integer NOT NULL,
                "templateKind" character varying NOT NULL,
                "number" character varying NOT NULL,
                "amendmentId" integer,
                "fileKey" character varying NOT NULL,
                "issuedAt" TIMESTAMP NOT NULL,
                "issuedByName" character varying NOT NULL,
                CONSTRAINT "PK_abcf155731bf3813513348d1011" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_f8186af9ba6edac472524225f5" ON "contract_document" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_contract_document_contract" ON "contract_document" ("contractId", "issuedAt")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "contract_document"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_contract_document"`);
    }
}
