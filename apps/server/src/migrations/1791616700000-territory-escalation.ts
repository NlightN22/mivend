import { MigrationInterface, QueryRunner } from 'typeorm';

// The ledger that makes each escalation notice go out once per counterparty, channel, level and episode (#433).
export class TerritoryEscalation1791616700000 implements MigrationInterface {
    name = 'TerritoryEscalation1791616700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_escalation" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "counterpartyId" integer NOT NULL, "channelId" integer NOT NULL, "level" integer NOT NULL, "sinceDay" date NOT NULL, CONSTRAINT "PK_c0a30654b78ea4093e93748df64" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_1f565961f3cc2101d0841429b4" ON "territory_escalation" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_escalation_episode" ON "territory_escalation" ("counterpartyId", "channelId", "level", "sinceDay")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_escalation"`);
    }
}
