import { MigrationInterface, QueryRunner } from 'typeorm';

// #469: a contract file may belong to an amendment; once linked, the link and the contract are frozen.
export class ContractFileAmendment1791804600000 implements MigrationInterface {
    name = 'ContractFileAmendment1791804600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_file" ADD "amendmentId" integer`);
        await queryRunner.query(
            `CREATE INDEX "IDX_contract_file_amendment" ON "contract_file" ("amendmentId") WHERE "amendmentId" IS NOT NULL`,
        );
        await queryRunner.query(
            `CREATE FUNCTION contract_file_amendment_frozen() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD."amendmentId" IS NOT NULL AND (NEW."amendmentId" IS DISTINCT FROM OLD."amendmentId" OR NEW."contractId" <> OLD."contractId") THEN RAISE EXCEPTION 'a contract file linked to an amendment cannot be moved'; END IF; RETURN NEW; END $$`,
        );
        await queryRunner.query(
            `CREATE TRIGGER "contract_file_amendment_frozen" BEFORE UPDATE ON "contract_file" FOR EACH ROW EXECUTE FUNCTION contract_file_amendment_frozen()`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TRIGGER "contract_file_amendment_frozen" ON "contract_file"`);
        await queryRunner.query(`DROP FUNCTION contract_file_amendment_frozen()`);
        await queryRunner.query(`DROP INDEX "IDX_contract_file_amendment"`);
        await queryRunner.query(`ALTER TABLE "contract_file" DROP COLUMN "amendmentId"`);
    }
}
