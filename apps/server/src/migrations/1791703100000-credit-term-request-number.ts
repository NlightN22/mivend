import { MigrationInterface, QueryRunner } from 'typeorm';

// Prod has no term request rows; a dev row is numbered in id order without the instance prefix.
export class CreditTermRequestNumber1791703100000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_credit_term_request" START 1`,
        );
        await queryRunner.query(`ALTER TABLE "credit_term_request" ADD "number" character varying`);
        await queryRunner.query(
            `UPDATE "credit_term_request" r SET "number" = lpad(n.val::text, 7, '0')
             FROM (SELECT id, nextval('mivend_number_seq_credit_term_request') AS val
                   FROM (SELECT id FROM "credit_term_request" ORDER BY id) o) n
             WHERE r.id = n.id`,
        );
        await queryRunner.query(
            `ALTER TABLE "credit_term_request" ALTER COLUMN "number" SET NOT NULL`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_credit_term_request_number" ON "credit_term_request" ("number")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_credit_term_request_number"`);
        await queryRunner.query(`ALTER TABLE "credit_term_request" DROP COLUMN "number"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_credit_term_request"`);
    }
}
