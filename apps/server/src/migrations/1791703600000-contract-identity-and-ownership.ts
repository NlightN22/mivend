import { MigrationInterface, QueryRunner } from 'typeorm';

// #469: contracts get a uuid, a human number, a portal version, a term and the ERP mirror; erpId turns nullable.
// Existing contracts get the bare 7-digit sequence value (SQL cannot know the instance code); new ones get code + 7 digits.
export class ContractIdentityAndOwnership1791703600000 implements MigrationInterface {
    name = 'ContractIdentityAndOwnership1791703600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" ALTER COLUMN "erpId" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "contract" ADD "uuid" uuid`);
        await queryRunner.query(`UPDATE "contract" SET "uuid" = gen_random_uuid()`);
        await queryRunner.query(`ALTER TABLE "contract" ALTER COLUMN "uuid" SET NOT NULL`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_dac8c6a79ed10c59be27a6036a" ON "contract" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_contract" START 1`,
        );
        await queryRunner.query(`ALTER TABLE "contract" ADD "number" character varying`);
        await queryRunner.query(
            `UPDATE "contract" k SET "number" = lpad(n.val::text, 7, '0')
             FROM (SELECT id, nextval('mivend_number_seq_contract') AS val
                   FROM (SELECT id FROM "contract" ORDER BY id) o) n
             WHERE k.id = n.id`,
        );
        await queryRunner.query(`ALTER TABLE "contract" ALTER COLUMN "number" SET NOT NULL`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_number" ON "contract" ("number")`,
        );
        await queryRunner.query(`ALTER TABLE "contract" ADD "version" integer NOT NULL DEFAULT 0`);
        await queryRunner.query(`ALTER TABLE "contract" ADD "contractDate" date`);
        await queryRunner.query(`ALTER TABLE "contract" ADD "validFrom" date`);
        await queryRunner.query(`ALTER TABLE "contract" ADD "validTo" date`);
        await queryRunner.query(`ALTER TABLE "contract" ADD "settlementMode" character varying`);
        await queryRunner.query(
            `CREATE TABLE "contract_erp" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "erpId" character varying NOT NULL, "name" character varying, "organizationId" character varying, "priceTypeId" character varying, "currency" character varying, "contractKind" character varying, "paymentKind" character varying, "paymentDelayDays" integer, "brandManufacturerId" character varying, "isActive" boolean, CONSTRAINT "PK_2f9c35f1a7cb2ff8e00680d59d9" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_a3dcbe688d110d896461687251" ON "contract_erp" ("erpId")`,
        );
        await queryRunner.query(
            `INSERT INTO "contract_erp" ("erpId", "name", "organizationId", "priceTypeId", "currency", "contractKind", "paymentKind", "paymentDelayDays", "brandManufacturerId", "isActive")
             SELECT "erpId", "name", "organizationId", "priceTypeId", "currency", "contractKind", "paymentKind", "paymentDelayDays", "brandManufacturerId", "isActive"
             FROM "contract" WHERE "erpId" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "contract_erp"`);
        for (const column of [
            'settlementMode',
            'validTo',
            'validFrom',
            'contractDate',
            'version',
        ]) {
            await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "${column}"`);
        }
        await queryRunner.query(`DROP INDEX "IDX_contract_number"`);
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "number"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_contract"`);
        await queryRunner.query(`DROP INDEX "IDX_dac8c6a79ed10c59be27a6036a"`);
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "uuid"`);
        await queryRunner.query(`DELETE FROM "contract" WHERE "erpId" IS NULL`);
        await queryRunner.query(`ALTER TABLE "contract" ALTER COLUMN "erpId" SET NOT NULL`);
    }
}
