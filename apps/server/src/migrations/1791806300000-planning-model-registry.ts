import { MigrationInterface, QueryRunner } from 'typeorm';

const SYSTEM_MODEL_CODE = 'system-territory';

type Query = (sql: string, params?: unknown[]) => Promise<unknown>;

const DIMENSIONS: Array<[code: string, name: string, isPeriod: boolean]> = [
    ['month', 'Month', true],
    ['company', 'Company', false],
    ['department', 'Department', false],
    ['territory', 'Territory', false],
    ['partner', 'Partner', false],
    ['brand', 'Brand', false],
    ['product_group', 'Product group', false],
    ['channel', 'Sales channel', false],
];

const KINDS: Array<[code: string, name: string]> = [
    ['financial', 'Financial plan'],
    ['territory', 'Territory plan'],
    ['partner', 'Partner development plan'],
    ['distribution', 'Distribution plan'],
];

// [kind, dimension, required]: what a model of the kind may carry.
const KIND_DIMENSIONS: Array<[string, string, boolean]> = [
    ['financial', 'month', true],
    ['financial', 'company', true],
    ['financial', 'brand', false],
    ['financial', 'department', false],
    ['financial', 'channel', false],
    ['territory', 'month', true],
    ['territory', 'department', true],
    ['territory', 'territory', false],
    ['territory', 'product_group', false],
    ['territory', 'brand', false],
    ['territory', 'channel', false],
    ['partner', 'month', true],
    ['partner', 'partner', true],
    ['partner', 'brand', false],
    ['partner', 'product_group', false],
    ['partner', 'channel', false],
    ['partner', 'department', false],
    ['distribution', 'month', true],
    ['distribution', 'territory', true],
    ['distribution', 'brand', true],
    ['distribution', 'channel', false],
];

// The shape of every plan made before models existed: a department plan, optionally of one territory.
const SYSTEM_DIMENSIONS: Array<[string, boolean]> = [
    ['month', true],
    ['department', true],
    ['territory', false],
];

async function seedPlanningModels(query: Query): Promise<void> {
    await query(
        `INSERT INTO "planning_dimension_kind" ("uuid", "code", "name", "isPeriod", "sortOrder")
         SELECT gen_random_uuid(), t.c, t.n, t.p, t.o FROM unnest($1::text[], $2::text[], $3::bool[], $4::int[]) AS t(c, n, p, o)
         ON CONFLICT DO NOTHING`,
        [
            DIMENSIONS.map(d => d[0]),
            DIMENSIONS.map(d => d[1]),
            DIMENSIONS.map(d => d[2]),
            DIMENSIONS.map((_, i) => i),
        ],
    );
    await query(
        `INSERT INTO "planning_model_kind" ("uuid", "code", "name", "sortOrder")
         SELECT gen_random_uuid(), t.c, t.n, t.o FROM unnest($1::text[], $2::text[], $3::int[]) AS t(c, n, o)
         ON CONFLICT DO NOTHING`,
        [KINDS.map(k => k[0]), KINDS.map(k => k[1]), KINDS.map((_, i) => i)],
    );
    await query(
        `INSERT INTO "planning_model_kind_dimension" ("uuid", "kindId", "dimensionKindId", "required")
         SELECT gen_random_uuid(), k.id, d.id, t.r FROM unnest($1::text[], $2::text[], $3::bool[]) AS t(k, d, r)
         JOIN "planning_model_kind" k ON k.code = t.k JOIN "planning_dimension_kind" d ON d.code = t.d
         ON CONFLICT DO NOTHING`,
        [
            KIND_DIMENSIONS.map(r => r[0]),
            KIND_DIMENSIONS.map(r => r[1]),
            KIND_DIMENSIONS.map(r => r[2]),
        ],
    );
    await query(
        `INSERT INTO "planning_model" ("uuid", "code", "kindId", "name", "granularity", "active", "system")
         SELECT gen_random_uuid(), $1, k.id, 'Territory plan', 'month', true, true FROM "planning_model_kind" k WHERE k.code = 'territory'
         ON CONFLICT DO NOTHING`,
        [SYSTEM_MODEL_CODE],
    );
    await query(
        `INSERT INTO "planning_model_dimension" ("uuid", "modelId", "dimensionKindId", "position", "required")
         SELECT gen_random_uuid(), m.id, d.id, t.p - 1, t.r FROM unnest($2::text[], $3::bool[]) WITH ORDINALITY AS t(d, r, p)
         JOIN "planning_model" m ON m.code = $1 JOIN "planning_dimension_kind" d ON d.code = t.d
         ON CONFLICT DO NOTHING`,
        [SYSTEM_MODEL_CODE, SYSTEM_DIMENSIONS.map(d => d[0]), SYSTEM_DIMENSIONS.map(d => d[1])],
    );
    await query(
        `UPDATE "sales_plan" SET "modelId" = (SELECT id FROM "planning_model" WHERE code = $1) WHERE "modelId" IS NULL`,
        [SYSTEM_MODEL_CODE],
    );
}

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
