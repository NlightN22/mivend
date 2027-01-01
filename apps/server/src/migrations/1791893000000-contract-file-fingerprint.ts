import { MigrationInterface, QueryRunner } from 'typeorm';

// Fingerprint and manual signature confirmation on a contract file (#548 C); additive, old rows stay null.
export class ContractFileFingerprint1791893000000 implements MigrationInterface {
    name = 'ContractFileFingerprint1791893000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract_file" ADD COLUMN IF NOT EXISTS "sha256" character varying(64),
                ADD COLUMN IF NOT EXISTS "origin" character varying,
                ADD COLUMN IF NOT EXISTS "signedOn" date,
                ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP WITH TIME ZONE,
                ADD COLUMN IF NOT EXISTS "confirmedByAdministratorId" character varying`,
        );
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_contract_file_sha256" ON "contract_file" ("sha256") WHERE "sha256" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_contract_file_sha256"`);
        await queryRunner.query(
            `ALTER TABLE "contract_file" DROP COLUMN "confirmedByAdministratorId", DROP COLUMN "confirmedAt", DROP COLUMN "signedOn", DROP COLUMN "origin", DROP COLUMN "sha256"`,
        );
    }
}
