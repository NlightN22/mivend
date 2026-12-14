import { MigrationInterface, QueryRunner } from 'typeorm';

const INDEXES: ReadonlyArray<{ name: string; on: string }> = [
    {
        name: 'IDX_payment_held_placement',
        on: `"payment" ("orderId")
             WHERE (metadata::jsonb -> 'placement' ->> 'route') = 'manager-confirmation'
               AND ((metadata::jsonb -> 'public' ->> 'creditLimitExceeded') = 'true'
                 OR (metadata::jsonb -> 'public' ->> 'creditOverdue') = 'true')`,
    },
    {
        name: 'IDX_order_reservation_open',
        on: `"order" ("updatedAt")
             WHERE "customFieldsReservationstate" IN ('AWAITING_CONFIRMATION', 'RESERVED')
               AND state <> 'Cancelled'`,
    },
    {
        name: 'IDX_check_result_point_unconfirmed',
        on: `"check_result" ("subjectId")
             WHERE "subjectType" = 'order' AND "checkCode" = 'delivery.freight-point-unconfirmed'
               AND stage = 'pre-send-to-erp'`,
    },
];

export class ApprovalSweepIndexes1791807400000 implements MigrationInterface {
    name = 'ApprovalSweepIndexes1791807400000';
    // CONCURRENTLY cannot run in a transaction; orders and payments must keep taking writes.
    transaction = false;

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const { name, on } of INDEXES) {
            await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
            await queryRunner.query(`CREATE INDEX CONCURRENTLY "${name}" ON ${on}`);
            const [index] = await queryRunner.query(
                `SELECT i.indisvalid AS "valid" FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = $1`,
                [name],
            );
            if (!index?.valid) throw new Error(`Index ${name} was not built valid`);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const { name } of [...INDEXES].reverse()) {
            await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
        }
    }
}
