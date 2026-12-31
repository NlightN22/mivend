import { MigrationInterface, QueryRunner } from 'typeorm';

const REASON = 'Auto-renewal is not provided for this contract type';

// #550: a type that does not renew; the equipment types go off and their contracts leave auto-renewal with a journal entry each.
export class ContractTypeNoAutoRenewal1791888000000 implements MigrationInterface {
    name = 'ContractTypeNoAutoRenewal1791888000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const prefix = process.env.INSTANCE_NUMBER_CODE;
        if (!prefix || !/^\d{3}$/.test(prefix)) {
            throw new Error('INSTANCE_NUMBER_CODE must be exactly 3 digits to number amendments');
        }
        await queryRunner.query(
            `ALTER TABLE "contract_type_setting" ADD "autoRenewalAllowed" boolean NOT NULL DEFAULT true`,
        );
        await queryRunner.query(
            `UPDATE "contract_type_setting" SET "autoRenewalAllowed" = false WHERE "nonCredit"`,
        );
        await queryRunner.query(
            `WITH hit AS (
                 SELECT k.id, k."renewalNoticeDays" AS days, nextval('mivend_number_seq_contract_amendment') AS val
                   FROM "contract" k
                   JOIN "contract_type_setting" s ON s.code = k."contractType" AND NOT s."autoRenewalAllowed"
                  WHERE k."autoRenewal" ORDER BY k.id
             ), journal AS (
                 INSERT INTO "contract_amendment" ("uuid", "number", "contractId", "effectiveFrom", "type", "beforeValues", "afterValues", "reason")
                 SELECT gen_random_uuid(), $1 || lpad(val::text, 7, '0'), id, CURRENT_DATE, 'terms-change',
                        jsonb_build_object('autoRenewal', true, 'renewalNoticeDays', days),
                        jsonb_build_object('autoRenewal', false, 'renewalNoticeDays', NULL), $2
                   FROM hit
             )
             UPDATE "contract" k SET "autoRenewal" = false, "renewalNoticeDays" = NULL, "version" = k."version" + 1
               FROM hit WHERE k.id = hit.id`,
            [prefix, REASON],
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract_type_setting" DROP COLUMN "autoRenewalAllowed"`,
        );
    }
}
