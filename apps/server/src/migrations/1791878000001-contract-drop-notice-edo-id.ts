import { MigrationInterface, QueryRunner } from 'typeorm';

// #497: the EDO id moved to the organization and the counterparty; the owner agreed to drop the unused column (2026-12-30).
export class ContractDropNoticeEdoId1791878000001 implements MigrationInterface {
    name = 'ContractDropNoticeEdoId1791878000001';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "noticeEdoId"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" ADD "noticeEdoId" character varying`);
    }
}
