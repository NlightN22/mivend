import { MigrationInterface, QueryRunner } from 'typeorm';

const TYPES = [
    'contract-commitment-shortfall',
    'contract-commitment-shortfall-client',
    'contract-commitment-unreachable',
];

// #469: the latest judgement of each contract commitment and its notification types; additive.
export class ContractCommitmentFact1791804900000 implements MigrationInterface {
    name = 'ContractCommitmentFact1791804900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "contract_commitment_fact" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "commitmentId" integer NOT NULL, "state" character varying NOT NULL, "unreachable" boolean NOT NULL DEFAULT false, "ratio" numeric(12,4), "consumed" numeric(18,3), "planToDate" numeric(18,3), "projected" numeric(18,3), "paceRequired" numeric(18,6), "paceActual" numeric(18,6), "evaluatedAt" TIMESTAMP NOT NULL, "lastReminderAt" TIMESTAMP, "lastDecisionNoticeAt" TIMESTAMP, "id" SERIAL NOT NULL, CONSTRAINT "PK_89e2e6c6bb325037a14fc006446" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_c8f94bc15c7cd2afadb12ee245" ON "contract_commitment_fact" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_commitment_fact_commitment" ON "contract_commitment_fact" ("commitmentId")`,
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
        await queryRunner.query(`DROP TABLE "contract_commitment_fact"`);
    }
}
