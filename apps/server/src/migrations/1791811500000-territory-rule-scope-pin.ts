import { MigrationInterface, QueryRunner } from 'typeorm';

// P3.6 adoption: a territory product rule may pin a published product scope version; additive.
export class TerritoryRuleScopePin1791811500000 implements MigrationInterface {
    name = 'TerritoryRuleScopePin1791811500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`ALTER TABLE "territory_product_rule" ADD "productScopeUuid" uuid`);
        await run(`ALTER TABLE "territory_product_rule" ADD "scopeVersion" integer`);
        await run(
            `ALTER TABLE "territory_product_rule" ADD CONSTRAINT "CHK_territory_product_rule_scope_pin" CHECK (("productScopeUuid" IS NULL) = ("scopeVersion" IS NULL))`,
        );
        await run(
            `CREATE INDEX "IDX_territory_product_rule_scope" ON "territory_product_rule" ("productScopeUuid") WHERE "productScopeUuid" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_territory_product_rule_scope"`);
        await queryRunner.query(
            `ALTER TABLE "territory_product_rule" DROP CONSTRAINT "CHK_territory_product_rule_scope_pin"`,
        );
        await queryRunner.query(`ALTER TABLE "territory_product_rule" DROP COLUMN "scopeVersion"`);
        await queryRunner.query(
            `ALTER TABLE "territory_product_rule" DROP COLUMN "productScopeUuid"`,
        );
    }
}
