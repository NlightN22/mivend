import { MigrationInterface, QueryRunner } from 'typeorm';

// The reporting hierarchy mirror: one row per ERP user pointing up to the direct managers.
export class EmployeeManager1791617800000 implements MigrationInterface {
    name = 'EmployeeManager1791617800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "employee_manager" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "erpId" character varying NOT NULL, "managerErpIds" character varying array NOT NULL DEFAULT '{}', "absenceReason" character varying, "departmentErpId" character varying, "positionErpId" character varying, "validFrom" TIMESTAMP, "sourceVersion" character varying NOT NULL DEFAULT '', "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_employee_manager_id" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_employee_manager_erpId" ON "employee_manager" ("erpId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "employee_manager"`);
    }
}
