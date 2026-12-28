import { MigrationInterface, QueryRunner } from 'typeorm';

// #525: the thresholds that mark a stuck exchange row become rows an operator can change.
export class ExchangeAttentionRule1791866000000 implements MigrationInterface {
    name = 'ExchangeAttentionRule1791866000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "exchange_attention_rule" (
                "code" character varying NOT NULL,
                "value" integer NOT NULL,
                "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_exchange_attention_rule" PRIMARY KEY ("code"),
                CONSTRAINT "CHK_exchange_attention_rule_value" CHECK ("value" >= 1)
            )`,
        );
        await queryRunner.query(
            `INSERT INTO "exchange_attention_rule" ("code", "value") VALUES
                ('outbox.pending-older-than-minutes', 30),
                ('outbox.retries-above', 5),
                ('inbox.pending-older-than-minutes', 30),
                ('unsent.failed-older-than-minutes', 30),
                ('unsent.waiting-older-than-minutes', 480)
             ON CONFLICT ("code") DO NOTHING`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "exchange_attention_rule"`);
    }
}
