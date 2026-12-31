import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderErpTraceEntry1791884000000 implements MigrationInterface {
    name = 'OrderErpTraceEntry1791884000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "order_erp_trace_entry" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "orderId" integer NOT NULL,
                "kind" character varying NOT NULL,
                "facts" jsonb,
                "occurredAt" TIMESTAMP NOT NULL,
                "dismissedAt" TIMESTAMP,
                "dismissedByAdministratorId" integer,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_order_erp_trace_entry" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_f37a8fd98060cf7789e30a0f4d" ON "order_erp_trace_entry" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_0920223dd7b9976cdc8df05075" ON "order_erp_trace_entry" ("orderId", "id")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "order_erp_trace_entry"`);
    }
}
