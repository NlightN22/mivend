import { MigrationInterface, QueryRunner } from 'typeorm';

const TYPES = ['contract-commitment-forecast', 'contract-commitment-forecast-client'];

// #538: monthly cut-offs of the commitment judgement, the end-of-period forecast and its two notification types; additive.
export class CommitmentCutoffForecast1791869000000 implements MigrationInterface {
    name = 'CommitmentCutoffForecast1791869000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "contract_commitment_cutoff" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "commitmentId" integer NOT NULL, "month" date NOT NULL, "cutoffDate" date NOT NULL, "state" character varying NOT NULL, "ratio" numeric(12,4), "consumed" numeric(18,3) NOT NULL, "planToDate" numeric(18,3) NOT NULL, "projected" numeric(18,3) NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_contract_commitment_cutoff" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_commitment_cutoff_uuid" ON "contract_commitment_cutoff" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_commitment_cutoff_month" ON "contract_commitment_cutoff" ("commitmentId", "month")`,
        );
        await queryRunner.query(
            `ALTER TABLE "contract_commitment_fact" ADD "forecastRatio" numeric(12,4), ADD "lastForecastNoticeAt" TIMESTAMP`,
        );
        for (const code of TYPES) {
            await queryRunner.query(
                `INSERT INTO "notification_type_setting" ("uuid", "code", "enabledFrom")
                 VALUES (gen_random_uuid(), $1, CURRENT_DATE)
                 ON CONFLICT ("code") DO NOTHING`,
                [code],
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "notification_type_setting" WHERE "code" = ANY($1)`, [
            TYPES,
        ]);
        await queryRunner.query(
            `ALTER TABLE "contract_commitment_fact" DROP COLUMN "lastForecastNoticeAt", DROP COLUMN "forecastRatio"`,
        );
        await queryRunner.query(`DROP TABLE "contract_commitment_cutoff"`);
    }
}
