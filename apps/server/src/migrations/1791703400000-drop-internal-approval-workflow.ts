import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropInternalApprovalWorkflow1791703400000 implements MigrationInterface {
    name = 'DropInternalApprovalWorkflow1791703400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_a90a6bc75195e6cf6d9b310d92"`);
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" DROP COLUMN "approvalRequestId"`,
        );
        await queryRunner.query(`DROP TABLE "approval_step"`);
        await queryRunner.query(`DROP TABLE "approval_request"`);
        await queryRunner.query(`DROP TABLE "workflow_definition"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "requestType" character varying NOT NULL, "payload" text NOT NULL, "status" character varying NOT NULL DEFAULT 'pending', "currentStepIndex" integer NOT NULL DEFAULT '0', "requestedByAdministratorId" character varying, "xstateSnapshot" text, "decidedAt" TIMESTAMP, "version" integer NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_7ec7f6581285148e265d3415327" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_f8268063f06b79a99660250f2a" ON "approval_request" ("requestType")`,
        );
        await queryRunner.query(
            `CREATE TABLE "approval_step" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "approvalRequestId" character varying NOT NULL, "stepIndex" integer NOT NULL, "requiredRole" character varying NOT NULL, "approverAdministratorId" character varying, "wasEscalated" boolean NOT NULL DEFAULT false, "escalatedByAdministratorId" character varying, "escalatedToAdministratorId" character varying, "decision" character varying, "comment" text, "decidedAt" TIMESTAMP, "id" SERIAL NOT NULL, CONSTRAINT "PK_ce4e7284448d965d64c1b89ee39" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_e4edf66154be106f182678e2d4" ON "approval_step" ("approvalRequestId", "stepIndex")`,
        );
        await queryRunner.query(
            `CREATE TABLE "workflow_definition" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "requestType" character varying NOT NULL, "displayName" character varying NOT NULL, "stepsJson" text NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_85af8b533afa5d71f1ea9663ad3" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_fdb4fbde8137a7166e1b16633a" ON "workflow_definition" ("requestType")`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD "approvalRequestId" character varying`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_a90a6bc75195e6cf6d9b310d92" ON "discount_registry_entry" ("approvalRequestId")`,
        );
    }
}
