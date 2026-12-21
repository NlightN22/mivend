import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractFileErp1791837000000 implements MigrationInterface {
    name = 'ContractFileErp1791837000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "contract_file_erp" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "entityId" character varying NOT NULL, "version" character varying NOT NULL, "contractErpId" character varying, "fileName" character varying, "mimeType" character varying, "sizeBytes" integer, "contentHash" character varying, "addedAt" TIMESTAMP, "downloadUrl" text, "downloadUrlExpiresAt" TIMESTAMP, "isDeleted" boolean NOT NULL DEFAULT false, "status" character varying NOT NULL, "contractFileUuid" uuid, "syncQueuedAt" TIMESTAMP, "lastError" text, CONSTRAINT "PK_7d426763589f2f0613b981a2fe9" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_a74e2beb3aa676bab87959f25b" ON "contract_file_erp" ("entityId") `,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_0622ada45fcfb5eabfe0e08da9" ON "contract_file_erp" ("status") `,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "contract_file_erp"`);
    }
}
