import { MigrationInterface, QueryRunner } from 'typeorm';

// Contract types outside the credit figures, keyed by the ERP contract type value (#492); additive.
export class ContractTypeSetting1791809000000 implements MigrationInterface {
    name = 'ContractTypeSetting1791809000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `CREATE TABLE "contract_type_setting" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "code" character varying NOT NULL, "nonCredit" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_d776d465bd91dfac42039038de9" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_6767e9de986ab334f4e6ebba2a" ON "contract_type_setting" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_1fbdd3f986a1802a02f663c73f" ON "contract_type_setting" ("code")`,
        );
        await run(
            `INSERT INTO "contract_type_setting" ("uuid", "code", "nonCredit") VALUES (gen_random_uuid(), 'Оборудование', true)`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "contract_type_setting"`);
    }
}
