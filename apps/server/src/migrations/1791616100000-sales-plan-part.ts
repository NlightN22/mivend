import { MigrationInterface, QueryRunner } from 'typeorm';

// Sales plan parts submitted for approval one by one, and the request rows that point at them (#420).
export class SalesPlanPart1791616100000 implements MigrationInterface {
    name = 'SalesPlanPart1791616100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_plan_part" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "planId" integer NOT NULL,
                "versionId" integer NOT NULL,
                "anchorLineId" integer NOT NULL,
                "ordinal" integer NOT NULL,
                "number" character varying NOT NULL,
                "kind" character varying NOT NULL,
                "revision" integer NOT NULL DEFAULT 1,
                "status" character varying NOT NULL DEFAULT 'submitted',
                "submittedByAdministratorId" character varying NOT NULL,
                "submittedAt" TIMESTAMP WITH TIME ZONE,
                "decidedAt" TIMESTAMP WITH TIME ZONE,
                "decidedBy" character varying,
                "returnComment" text,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_51bfbdb6153273ac076d9404ff1" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_7127c1f5aad1548d4c4d0ffde9" ON "sales_plan_part" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_part_anchor" ON "sales_plan_part" ("versionId", "anchorLineId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_part_ordinal" ON "sales_plan_part" ("versionId", "ordinal")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_part_number" ON "sales_plan_part" ("number")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_part_plan" ON "sales_plan_part" ("planId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_plan_approval_request" ADD "partId" integer, ADD "partRevision" integer`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_plan_approval_request" RENAME COLUMN "versionUuid" TO "documentUuid"`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_plan_approval_request" RENAME COLUMN "versionNumber" TO "documentVersion"`,
        );
        await queryRunner.query(`DROP INDEX "IDX_external_plan_approval_request_version"`);
        await queryRunner.query(
            `CREATE INDEX "IDX_external_plan_approval_request_version" ON "external_plan_approval_request" ("versionId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_plan_approval_request_part" ON "external_plan_approval_request" ("partId", "partRevision") WHERE "partId" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_external_plan_approval_request_part"`);
        await queryRunner.query(
            `ALTER TABLE "external_plan_approval_request" RENAME COLUMN "documentVersion" TO "versionNumber"`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_plan_approval_request" RENAME COLUMN "documentUuid" TO "versionUuid"`,
        );
        await queryRunner.query(`DROP INDEX "IDX_external_plan_approval_request_version"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_plan_approval_request_version" ON "external_plan_approval_request" ("versionId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_plan_approval_request" DROP COLUMN "partRevision", DROP COLUMN "partId"`,
        );
        await queryRunner.query(`DROP TABLE "sales_plan_part"`);
    }
}
