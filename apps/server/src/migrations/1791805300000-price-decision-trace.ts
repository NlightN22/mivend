import { MigrationInterface, QueryRunner } from 'typeorm';

// #481: the price decision of every order line, kept when the order is confirmed; additive.
export class PriceDecisionTrace1791805300000 implements MigrationInterface {
    name = 'PriceDecisionTrace1791805300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "price_decision_trace" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "orderId" integer NOT NULL, "orderUuid" uuid NOT NULL, "confirmationNo" integer NOT NULL, "orderHash" character varying(64) NOT NULL, "orderLineId" integer NOT NULL, "kind" character varying NOT NULL, "ruleId" character varying, "ruleVersion" character varying(64), "setterErpId" character varying, "priceTypeCode" character varying, "basePrice" integer NOT NULL, "percent" double precision, "unitPrice" integer NOT NULL, "storedUnitPrice" integer NOT NULL, "quantity" integer NOT NULL, "unitAmount" integer NOT NULL, "candidates" jsonb NOT NULL, "candidatesTruncated" boolean NOT NULL DEFAULT false, "id" SERIAL NOT NULL, CONSTRAINT "PK_5355e65e1be0a534d915c4e87e0" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_74fbe798cfa084369c81fdb4b6" ON "price_decision_trace" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_price_decision_trace_order" ON "price_decision_trace" ("orderId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_price_decision_trace_key" ON "price_decision_trace" ("orderUuid", "confirmationNo", "orderLineId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "price_decision_trace"`);
    }
}
