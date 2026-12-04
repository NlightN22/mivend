import { MigrationInterface, QueryRunner } from 'typeorm';

// Every transfer goes to the approvals service, so the flag no longer says anything.
export class DropTransferRequiresApproval1791701100000 implements MigrationInterface {
    name = 'DropTransferRequiresApproval1791701100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory_transfer_request" DROP COLUMN "requiresApproval"`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory_transfer_request" ADD "requiresApproval" boolean NOT NULL DEFAULT true`,
        );
    }
}
