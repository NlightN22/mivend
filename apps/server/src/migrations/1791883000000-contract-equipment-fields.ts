import { MigrationInterface, QueryRunner } from 'typeorm';

// Equipment value and write-off percent of a non-credit contract (#492); additive, empty for every existing contract.
export class ContractEquipmentFields1791883000000 implements MigrationInterface {
    name = 'ContractEquipmentFields1791883000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" ADD "equipmentValueMinor" bigint`);
        await queryRunner.query(
            `ALTER TABLE "contract" ADD "equipmentWriteOffPercent" numeric(5,2)`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "equipmentWriteOffPercent"`);
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "equipmentValueMinor"`);
    }
}
