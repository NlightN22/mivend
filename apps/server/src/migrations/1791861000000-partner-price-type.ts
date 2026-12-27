import { MigrationInterface, QueryRunner } from 'typeorm';

export class PartnerPriceType1791861000000 implements MigrationInterface {
    name = 'PartnerPriceType1791861000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner" ADD COLUMN IF NOT EXISTS "priceTypeId" integer`,
        );
        // One-time backfill from the type pricing used before: the active main contract, else the customer type.
        await queryRunner.query(`
            UPDATE "partner" pa SET "priceTypeId" = agreed."priceTypeId"
            FROM (
                SELECT pc."partnerId", min(eff."priceTypeId") AS "priceTypeId"
                FROM "partner_counterparty" pc
                JOIN "customer" cu ON cu."customFieldsCounterpartyid"::text = pc."counterpartyId"::text
                JOIN "counterparty" cp ON cp.id = pc."counterpartyId"
                CROSS JOIN LATERAL (SELECT COALESCE(
                    (SELECT mpt.id FROM "contract" mco
                       JOIN "price_type" mpt ON mpt."externalId" = mco."priceTypeId" AND mpt."isActive" = true
                      WHERE mco."erpId" = cp."mainContractId" AND mco."isActive" = true),
                    (SELECT cpt."priceTypeId" FROM "customer_price_type" cpt
                      WHERE cpt."customerId"::varchar = cu.id::varchar LIMIT 1)) AS "priceTypeId") eff
                JOIN "price_type" st ON st.id = eff."priceTypeId" AND st."isPurchase" = false
                WHERE pc."validTo" IS NULL
                GROUP BY pc."partnerId"
                HAVING count(DISTINCT eff."priceTypeId") = 1
            ) agreed
            WHERE pa.id = agreed."partnerId" AND pa."priceTypeId" IS NULL
        `);
    }

    // Owner 2026-12-27: the partner price type is mivend-only data; no rollback.
    public async down(): Promise<void> {
        return;
    }
}
