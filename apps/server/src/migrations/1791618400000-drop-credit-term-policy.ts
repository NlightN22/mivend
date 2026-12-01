import { MigrationInterface, QueryRunner } from 'typeorm';

// The approvals service decides the route of a term extension; the local policy no longer decides anything (#437).
export class DropCreditTermPolicy1791618400000 implements MigrationInterface {
    name = 'DropCreditTermPolicy1791618400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM check_policy WHERE "checkCode" = 'manager.credit-term-extension'`,
        );
    }

    public async down(): Promise<void> {
        // The removed policy rows are not restored.
    }
}
