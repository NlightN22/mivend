import { seedPlanningModels } from '@mivend/plugin-sales-planning/dist/src/planning-model/planning-model-seed';
import { MigrationInterface, QueryRunner } from 'typeorm';

// #471 P4.2: planning model registry; every existing plan is put on the system territory model, nothing else changes.
export class PlanningModelRegistry1791806300000 implements MigrationInterface {
    name = 'PlanningModelRegistry1791806300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "planning_model_kind" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "code" character varying NOT NULL, "name" character varying NOT NULL, "sortOrder" integer NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_2b3b149d132324a088aa784f784" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_c9fc44c2044a18cd5a1d61cceb" ON "planning_model_kind" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE TABLE "planning_dimension_kind" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "code" character varying NOT NULL, "name" character varying NOT NULL, "isPeriod" boolean NOT NULL DEFAULT false, "sortOrder" integer NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_1eabba9e4555c64088ea344441a" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_45684f80796eeab4b9f17f2205" ON "planning_dimension_kind" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE TABLE "planning_model_kind_dimension" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "kindId" integer NOT NULL, "dimensionKindId" integer NOT NULL, "required" boolean NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_018c63f562706ba40ee73c07057" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_ffd6456093725c8a80b5cdec20" ON "planning_model_kind_dimension" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE TABLE "planning_model" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "code" character varying NOT NULL, "kindId" integer NOT NULL, "name" character varying NOT NULL, "granularity" character varying NOT NULL DEFAULT 'month', "active" boolean NOT NULL DEFAULT true, "system" boolean NOT NULL DEFAULT false, "id" SERIAL NOT NULL, CONSTRAINT "PK_ec8dd769b7e1c3a2f412672beef" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_3ed62d5633a35f1321fae1edcb" ON "planning_model" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE TABLE "planning_model_dimension" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "modelId" integer NOT NULL, "dimensionKindId" integer NOT NULL, "position" integer NOT NULL, "required" boolean NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_05d2dd0e19e67f1522e84a8e470" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_5ff7156ecaa6eea297c7ab16e0" ON "planning_model_dimension" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_planning_model_kind_code" ON "planning_model_kind" ("code")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_planning_dimension_kind_code" ON "planning_dimension_kind" ("code")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_planning_model_kind_dimension_pair" ON "planning_model_kind_dimension" ("kindId", "dimensionKindId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_planning_model_code" ON "planning_model" ("code")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_planning_model_dimension_kind" ON "planning_model_dimension" ("modelId", "dimensionKindId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_planning_model_dimension_position" ON "planning_model_dimension" ("modelId", "position")`,
        );
        await queryRunner.query(`ALTER TABLE "sales_plan" ADD "modelId" integer`);
        await queryRunner.query(
            `ALTER TABLE "planning_model_kind_dimension" ADD CONSTRAINT "FK_c7b0a280152aab2f0302fbf168d" FOREIGN KEY ("kindId") REFERENCES "planning_model_kind"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "planning_model_kind_dimension" ADD CONSTRAINT "FK_6c1f279a358151584561f69b210" FOREIGN KEY ("dimensionKindId") REFERENCES "planning_dimension_kind"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "planning_model" ADD CONSTRAINT "FK_8e6543c4b455697ec63fe833317" FOREIGN KEY ("kindId") REFERENCES "planning_model_kind"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "planning_model_dimension" ADD CONSTRAINT "FK_88a8b2846b60db4235318374b61" FOREIGN KEY ("modelId") REFERENCES "planning_model"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "planning_model_dimension" ADD CONSTRAINT "FK_1a1e9d672f47a1e95311088c666" FOREIGN KEY ("dimensionKindId") REFERENCES "planning_dimension_kind"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "sales_plan" ADD CONSTRAINT "FK_edfb8027c63c7d86be1c1777d01" FOREIGN KEY ("modelId") REFERENCES "planning_model"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await seedPlanningModels((sql, params) => queryRunner.query(sql, params));
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "sales_plan" DROP CONSTRAINT "FK_edfb8027c63c7d86be1c1777d01"`,
        );
        await queryRunner.query(`ALTER TABLE "sales_plan" DROP COLUMN "modelId"`);
        await queryRunner.query(`DROP TABLE "planning_model_dimension"`);
        await queryRunner.query(`DROP TABLE "planning_model"`);
        await queryRunner.query(`DROP TABLE "planning_model_kind_dimension"`);
        await queryRunner.query(`DROP TABLE "planning_dimension_kind"`);
        await queryRunner.query(`DROP TABLE "planning_model_kind"`);
    }
}
