import { MigrationInterface, QueryRunner } from 'typeorm';

export class MarketingActivityMechanic1791845000000 implements MigrationInterface {
    name = 'MarketingActivityMechanic1791845000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "marketing_activity_mechanic" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "activityId" integer NOT NULL, "registryEntryId" integer NOT NULL, "position" integer NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_marketing_activity_mechanic" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_4c01935ab31d3e1172a28fdabc" ON "marketing_activity_mechanic" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_marketing_activity_mechanic_activity" ON "marketing_activity_mechanic" ("activityId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_marketing_activity_mechanic_entry" ON "marketing_activity_mechanic" ("registryEntryId")`,
        );
        await queryRunner.query(
            `INSERT INTO "marketing_activity_mechanic" ("uuid", "activityId", "registryEntryId", "position") SELECT gen_random_uuid(), "id", "registryEntryId", 0 FROM "marketing_activity"`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "marketing_activity_mechanic"`);
    }
}
