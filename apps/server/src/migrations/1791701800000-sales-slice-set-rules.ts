import { MigrationInterface, QueryRunner } from 'typeorm';

export class SalesSliceSetRules1791701800000 implements MigrationInterface {
    name = 'SalesSliceSetRules1791701800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_slice_set_rule" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "setId" integer NOT NULL, "exclude" boolean NOT NULL, "validFrom" date NOT NULL, "validTo" date, "filter" jsonb NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_5a1e7692b4d4c83d02f2281aa82" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_4b9faad5e85debfc21786da2c4" ON "sales_slice_set_rule" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_slice_set_rule_set" ON "sales_slice_set_rule" ("setId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "sales_slice_set_rule"`);
    }
}
