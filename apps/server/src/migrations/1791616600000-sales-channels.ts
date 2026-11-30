import { MigrationInterface, QueryRunner } from 'typeorm';

// The sales channel becomes a directory entry; the old channel strings become rows named after them (#433).
export class SalesChannels1791616600000 implements MigrationInterface {
    name = 'SalesChannels1791616600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_channel" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "name" character varying NOT NULL, "active" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_d1eb0b923ea5a0eb1e0916191f1" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_e0482616325e7b345e79704726" ON "sales_channel" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_channel_name" ON "sales_channel" (lower("name"))`,
        );
        await queryRunner.query(
            `INSERT INTO "sales_channel" ("uuid", "name") SELECT gen_random_uuid(), "channel" FROM (SELECT "channel" FROM "territory" UNION SELECT "channel" FROM "territory_member") "c" ORDER BY "channel"`,
        );
        for (const table of ['territory', 'territory_member']) {
            await queryRunner.query(`ALTER TABLE "${table}" ADD "channelId" integer`);
            await queryRunner.query(
                `UPDATE "${table}" "x" SET "channelId" = "c"."id" FROM "sales_channel" "c" WHERE "c"."name" = "x"."channel"`,
            );
            await queryRunner.query(`ALTER TABLE "${table}" ALTER COLUMN "channelId" SET NOT NULL`);
        }
        await queryRunner.query(`DROP INDEX "IDX_territory_member_open"`);
        await queryRunner.query(`ALTER TABLE "territory" DROP COLUMN "channel"`);
        await queryRunner.query(`ALTER TABLE "territory_member" DROP COLUMN "channel"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_member_open" ON "territory_member" ("counterpartyId", "channelId") WHERE "validTo" IS NULL`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_channel" ON "territory" ("channelId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "territory" ADD CONSTRAINT "FK_d366cdea27348a589240bc7b637" FOREIGN KEY ("channelId") REFERENCES "sales_channel"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "territory_member" ADD CONSTRAINT "FK_7a0bf7267d29195597f88a84b15" FOREIGN KEY ("channelId") REFERENCES "sales_channel"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory_member" DROP CONSTRAINT "FK_7a0bf7267d29195597f88a84b15"`,
        );
        await queryRunner.query(
            `ALTER TABLE "territory" DROP CONSTRAINT "FK_d366cdea27348a589240bc7b637"`,
        );
        await queryRunner.query(`DROP INDEX "IDX_territory_member_open"`);
        await queryRunner.query(`DROP INDEX "IDX_territory_channel"`);
        for (const table of ['territory', 'territory_member']) {
            await queryRunner.query(`ALTER TABLE "${table}" ADD "channel" character varying`);
            await queryRunner.query(
                `UPDATE "${table}" "x" SET "channel" = "c"."name" FROM "sales_channel" "c" WHERE "c"."id" = "x"."channelId"`,
            );
            await queryRunner.query(`ALTER TABLE "${table}" ALTER COLUMN "channel" SET NOT NULL`);
            await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "channelId"`);
        }
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_member_open" ON "territory_member" ("counterpartyId", "channel") WHERE "validTo" IS NULL`,
        );
        await queryRunner.query(`DROP TABLE "sales_channel"`);
    }
}
