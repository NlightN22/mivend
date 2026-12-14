import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: the template version special terms and marketing activities were made from.
export class DocumentTemplateRef1791808420000 implements MigrationInterface {
    name = 'DocumentTemplateRef1791808420000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "discount_registry_entry" ADD "template" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "discount_registry_entry" DROP COLUMN "template"`);
    }
}
