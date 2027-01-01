import { MigrationInterface, QueryRunner } from 'typeorm';

// The advisory read of a scan's QR code (#548 B1); additive, nullable, existing files stay unverified.
export class ContractFileVerification1791896000000 implements MigrationInterface {
    name = 'ContractFileVerification1791896000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_file"
            ADD COLUMN IF NOT EXISTS "verificationStatus" character varying,
            ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN IF NOT EXISTS "verificationFacts" jsonb,
            ADD COLUMN IF NOT EXISTS "mismatchAcknowledged" boolean NOT NULL DEFAULT false`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_file"
            DROP COLUMN "mismatchAcknowledged", DROP COLUMN "verificationFacts",
            DROP COLUMN "verifiedAt", DROP COLUMN "verificationStatus"`);
    }
}
