import { MigrationInterface, QueryRunner } from 'typeorm';

// Shared sales ranking per channel: the slow aggregate is computed once and read by every process.
export class PopularRanking1791810300000 implements MigrationInterface {
    name = 'PopularRanking1791810300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "popular_ranking" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "channelId" integer NOT NULL, "productIds" jsonb NOT NULL, "computedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_popular_ranking" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_ee1b0c4708d19bf2f3fe35ddfd" ON "popular_ranking" ("channelId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "popular_ranking"`);
    }
}
