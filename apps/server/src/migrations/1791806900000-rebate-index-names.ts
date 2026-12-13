import { MigrationInterface, QueryRunner } from 'typeorm';

const RENAMES: Array<[string, string]> = [
    ['IDX_rebate_template_uuid', 'IDX_c6b209c4bde5d77740a979f45a'],
    ['IDX_rebate_agreement_uuid', 'IDX_5eb4c5195fb5ce1686c07968fd'],
    ['IDX_rebate_accrual_slice_uuid', 'IDX_8ed3ea0d7ab41417b0baa749a9'],
    ['IDX_rebate_settlement_uuid', 'IDX_e592e7f66da5a64f233ac3d610'],
];

// #484: the uuid indexes carry the names TypeORM derives from the shared entity base, so the migrations and the entities agree.
export class RebateIndexNames1791806900000 implements MigrationInterface {
    name = 'RebateIndexNames1791806900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const [from, to] of RENAMES) {
            await queryRunner.query(`ALTER INDEX IF EXISTS "${from}" RENAME TO "${to}"`);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const [from, to] of RENAMES) {
            await queryRunner.query(`ALTER INDEX IF EXISTS "${to}" RENAME TO "${from}"`);
        }
    }
}
