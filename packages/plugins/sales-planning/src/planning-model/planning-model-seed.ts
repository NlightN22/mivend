export const SYSTEM_MODEL_CODE = 'system-territory';
export const SYSTEM_FINANCIAL_CODE = 'system-financial';
export const SYSTEM_DISTRIBUTION_CODE = 'system-distribution';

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

// [code, name, default composition policy]: the territory plan freezes its participants on the composition day.
const KINDS: Array<[code: string, name: string, policy: string]> = [
    ['financial', 'Financial plan', 'DYNAMIC'],
    ['territory', 'Territory plan', 'FIXED'],
    ['partner', 'Partner development plan', 'DYNAMIC'],
    ['distribution', 'Distribution plan', 'FIXED'],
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

// The shape of a company financial plan: a month of company lines, the brand being a KPI slice (P4.6).
const FINANCIAL_DIMENSIONS: Array<[string, boolean]> = [
    ['month', true],
    ['company', true],
    ['brand', false],
];

// The shape of a distribution plan: a month of territory and brand lines (P4.5).
const DISTRIBUTION_DIMENSIONS: Array<[string, boolean]> = [
    ['month', true],
    ['territory', true],
    ['brand', true],
];

// Idempotent: the migration and the bootstrap of synchronize contours run the same statements.
export async function seedPlanningModels(query: Query): Promise<void> {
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
        `INSERT INTO "planning_model_kind" ("uuid", "code", "name", "sortOrder", "defaultCompositionPolicy")
         SELECT gen_random_uuid(), t.c, t.n, t.o, t.p FROM unnest($1::text[], $2::text[], $3::int[], $4::text[]) AS t(c, n, o, p)
         ON CONFLICT DO NOTHING`,
        [KINDS.map(k => k[0]), KINDS.map(k => k[1]), KINDS.map((_, i) => i), KINDS.map(k => k[2])],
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
        `INSERT INTO "planning_model" ("uuid", "code", "kindId", "name", "granularity", "active", "system", "reserveAllowed")
         SELECT gen_random_uuid(), $1, k.id, 'Territory plan', 'month', true, true, true FROM "planning_model_kind" k WHERE k.code = 'territory'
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
    await query(
        `INSERT INTO "planning_model" ("uuid", "code", "kindId", "name", "granularity", "active", "system", "reserveAllowed", "compositionPolicy")
         SELECT gen_random_uuid(), $1, k.id, 'Financial plan', 'month', true, true, false, 'DYNAMIC' FROM "planning_model_kind" k WHERE k.code = 'financial'
         ON CONFLICT DO NOTHING`,
        [SYSTEM_FINANCIAL_CODE],
    );
    await query(
        `INSERT INTO "planning_model" ("uuid", "code", "kindId", "name", "granularity", "active", "system", "reserveAllowed", "compositionPolicy")
         SELECT gen_random_uuid(), $1, k.id, 'Distribution plan', 'month', true, true, false, 'FIXED' FROM "planning_model_kind" k WHERE k.code = 'distribution'
         ON CONFLICT DO NOTHING`,
        [SYSTEM_DISTRIBUTION_CODE],
    );
    const dimensions = `INSERT INTO "planning_model_dimension" ("uuid", "modelId", "dimensionKindId", "position", "required")
         SELECT gen_random_uuid(), m.id, d.id, t.p - 1, t.r FROM unnest($2::text[], $3::bool[]) WITH ORDINALITY AS t(d, r, p)
         JOIN "planning_model" m ON m.code = $1 JOIN "planning_dimension_kind" d ON d.code = t.d
         ON CONFLICT DO NOTHING`;
    await query(dimensions, [
        SYSTEM_FINANCIAL_CODE,
        FINANCIAL_DIMENSIONS.map(d => d[0]),
        FINANCIAL_DIMENSIONS.map(d => d[1]),
    ]);
    await query(dimensions, [
        SYSTEM_DISTRIBUTION_CODE,
        DISTRIBUTION_DIMENSIONS.map(d => d[0]),
        DISTRIBUTION_DIMENSIONS.map(d => d[1]),
    ]);
}
