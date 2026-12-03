import { MigrationInterface, QueryRunner } from 'typeorm';

// Order.reservationDays decided nothing: the reserve time comes from the reservation kind and the ceiling.
export class DropOrderReservationDays1791700200000 implements MigrationInterface {
    name = 'DropOrderReservationDays1791700200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "order" DROP COLUMN IF EXISTS "customFieldsReservationdays"`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "order" ADD "customFieldsReservationdays" integer DEFAULT '3'`,
        );
    }
}
