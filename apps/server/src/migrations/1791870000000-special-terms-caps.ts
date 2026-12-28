import { MigrationInterface, QueryRunner } from 'typeorm';

// #537: hard caps on special terms by commitment level (rows an authorised role edits) and the level on the registry row.
export class SpecialTermsCaps1791870000000 implements MigrationInterface {
    name = 'SpecialTermsCaps1791870000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "special_terms_limit" (
                "code" character varying NOT NULL,
                "value" integer NOT NULL,
                "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_special_terms_limit" PRIMARY KEY ("code"),
                CONSTRAINT "CHK_special_terms_limit_value" CHECK ("value" >= 1)
            )`,
        );
        await queryRunner.query(
            `INSERT INTO "special_terms_limit" ("code", "value") VALUES
                ('percent-cap.none', 5),
                ('percent-cap.own', 7),
                ('max-months', 3)
             ON CONFLICT ("code") DO NOTHING`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "commitmentLevel" character varying(20)`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" DROP COLUMN IF EXISTS "commitmentLevel"`,
        );
        await queryRunner.query(`DROP TABLE IF EXISTS "special_terms_limit"`);
    }
}
