import { MigrationInterface, QueryRunner } from 'typeorm';

// #497: legal facts of the printed contract; additive, nullable.
export class ContractLegalFields1791874000000 implements MigrationInterface {
    name = 'ContractLegalFields1791874000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract" ADD "signerName" text, ADD "signerBasis" text, ADD "signingChannel" character varying, ADD "signedOn" date, ADD "templateVersion" character varying, ADD "terminationReason" text, ADD "terminatedOn" date, ADD "vatRatePercent" numeric(5,2), ADD "deliveryTerms" text, ADD "noticeEmail" character varying, ADD "noticeEdoId" character varying`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract" DROP COLUMN "noticeEdoId", DROP COLUMN "noticeEmail", DROP COLUMN "deliveryTerms", DROP COLUMN "vatRatePercent", DROP COLUMN "terminatedOn", DROP COLUMN "terminationReason", DROP COLUMN "templateVersion", DROP COLUMN "signedOn", DROP COLUMN "signingChannel", DROP COLUMN "signerBasis", DROP COLUMN "signerName"`,
        );
    }
}
