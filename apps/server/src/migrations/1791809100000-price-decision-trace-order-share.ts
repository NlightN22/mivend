import { MigrationInterface, QueryRunner } from 'typeorm';

// #481: the line's share of the order-level discount in the decision trace; additive.
export class PriceDecisionTraceOrderShare1791809100000 implements MigrationInterface {
    name = 'PriceDecisionTraceOrderShare1791809100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "price_decision_trace" ADD "orderDiscountShare" integer NOT NULL DEFAULT '0'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "price_decision_trace" DROP COLUMN "orderDiscountShare"`,
        );
    }
}
