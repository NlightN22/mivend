import { MigrationInterface, QueryRunner } from 'typeorm';

// #455: the client purchase facts read realizations and returns of one counterparty by date.
export class ErpSalesDocumentCounterpartyDate1791700500000 implements MigrationInterface {
    name = 'ErpSalesDocumentCounterpartyDate1791700500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE INDEX "IDX_erp_sales_document_counterparty_date" ON "erp_sales_document" ("counterpartyId", "date") WHERE "kind" IN ('goods-and-services-sale', 'customer-goods-return')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_erp_sales_document_counterparty_date"`);
    }
}
