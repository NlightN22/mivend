import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { resolve } from 'path';
import { MechanismTemplateReadService } from '../../templates/mechanism-template-read.service';
import { MechanismTemplateSeed } from '../../templates/mechanism-template-seed';
import {
    MechanismTemplateError,
    MechanismTemplateService,
} from '../../templates/mechanism-template.service';
import type { TemplateContent } from '../../templates/mechanism-template.types';

// Real Postgres, the pre-existing table taken through the real migration: immutability of a published version and concurrent writers.
const { schema, extra } = testSchemaOptions('mechanism_template');
const ctx = {} as never;
// A computed path keeps the server's migration out of this package's build.
const MIGRATION = resolve(
    __dirname,
    '../../../../../../apps/server/src/migrations/1791808000000-mechanism-templates.ts',
);

let db: DataSource;
let service: MechanismTemplateService;
let reads: MechanismTemplateReadService;
let seed: MechanismTemplateSeed;
let counter = 0;

const content = (patch: Partial<TemplateContent> = {}): TemplateContent => ({
    name: 'Volume bonus',
    purpose: null,
    mechanics: ['rebate'],
    documentKinds: ['rebate-agreement'],
    allowedRoles: ['manager'],
    fieldRules: [{ field: 'ratePercent', presence: 'required', default: '2', min: 1, max: 5 }],
    controlLevel: 'standard',
    compatibility: 'largest-benefit',
    metrics: ['turnover'],
    intervals: ['quarter'],
    goalKinds: [],
    budgetPolicies: [],
    joiningModes: [],
    ...patch,
});
const code = async (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) => (e instanceof MechanismTemplateError ? e.code : String(e)),
    );
const rows = (): Promise<Array<{ uuid: string; version: number; status: string; name: string }>> =>
    db.query(`SELECT uuid, version, status, name FROM rebate_template ORDER BY version`);
const published = async (): Promise<string> => {
    const uuid = await service.create(ctx, content(), 1);
    await service.publish(ctx, uuid, 1, 1);
    return uuid;
};

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_template ("createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(), uuid uuid NOT NULL, id serial PRIMARY KEY, key varchar NOT NULL,
        version int NOT NULL DEFAULT 1, "nameKey" varchar NOT NULL, definition jsonb NOT NULL, status varchar NOT NULL DEFAULT 'draft')`);
    await db.query(
        `CREATE UNIQUE INDEX "IDX_rebate_template_key_version" ON rebate_template (key, version)`,
    );
    const runner = db.createQueryRunner();
    const { MechanismTemplates1791808000000 } = (await import(/* @vite-ignore */ MIGRATION)) as {
        MechanismTemplates1791808000000: new () => { up: (r: typeof runner) => Promise<void> };
    };
    await new MechanismTemplates1791808000000().up(runner);
    await runner.release();
    await db.query(`CREATE TABLE role (code varchar, description varchar)`);
    await db.query(`INSERT INTO role VALUES ('manager', 'Manager')`);
    const connection = createTestConnection(db);
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
    service = new MechanismTemplateService(connection, numbering as never);
    reads = new MechanismTemplateReadService(connection);
    seed = new MechanismTemplateSeed(connection, numbering as never);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(`TRUNCATE rebate_template`);
});

describe('MechanismTemplateService on real Postgres', () => {
    it('never changes a published version: an edit is a new version, publishing it retires the old one', async () => {
        const first = await published();
        const before = (
            await db.query(`SELECT * FROM rebate_template WHERE uuid = $1`, [first])
        )[0];
        expect(await code(service.updateDraft(ctx, first, 1, content({ name: 'Other' })))).toBe(
            'NOT_DRAFT',
        );
        expect(await code(service.publish(ctx, first, 1, 1))).toBe('NOT_DRAFT');

        const second = await service.newVersion(ctx, first, 1);
        await service.updateDraft(ctx, second, 1, content({ name: 'Other' }));
        expect(
            (await db.query(`SELECT * FROM rebate_template WHERE uuid = $1`, [first]))[0],
        ).toEqual(before);
        await service.publish(ctx, second, 2, 1);
        const after = (await db.query(`SELECT * FROM rebate_template WHERE uuid = $1`, [first]))[0];
        expect(after).toMatchObject({
            status: 'retired',
            name: before.name,
            definition: before.definition,
            fieldRules: before.fieldRules,
            number: before.number,
        });
        expect((await rows()).map(r => [r.version, r.status])).toEqual([
            [1, 'retired'],
            [2, 'published'],
        ]);
    });

    it('refuses a stale edit and publishing an incomplete draft', async () => {
        const uuid = await service.create(ctx, content({ intervals: [] }), 1);
        await service.updateDraft(ctx, uuid, 1, content({ intervals: [], name: 'B' }));
        expect(await code(service.updateDraft(ctx, uuid, 1, content()))).toBe('STALE');
        expect(await code(service.publish(ctx, uuid, 2, 1))).toBe('INVALID');
        expect((await rows())[0].status).toBe('draft');
    });

    it('refuses an unknown role', async () => {
        expect(await code(service.create(ctx, content({ allowedRoles: ['ghost'] }), 1))).toBe(
            'ROLE_UNKNOWN',
        );
    });

    it('publishes a draft once when two publish it together', async () => {
        const uuid = await service.create(ctx, content(), 1);
        const results = await Promise.all([
            code(service.publish(ctx, uuid, 1, 1)),
            code(service.publish(ctx, uuid, 1, 2)),
        ]);
        expect(results.sort()).toEqual(['NOT_DRAFT', 'ok']);
        expect((await rows()).map(r => r.status)).toEqual(['published']);
    });

    it('creates one draft when two ask for a new version together', async () => {
        const uuid = await published();
        const results = await Promise.all([
            code(service.newVersion(ctx, uuid, 1)),
            code(service.newVersion(ctx, uuid, 2)),
        ]);
        expect(results.sort()).toEqual(['DRAFT_EXISTS', 'ok']);
        expect((await rows()).map(r => r.version)).toEqual([1, 2]);
    });

    it('lets an edit or a publish win, never publishes content the publisher did not see', async () => {
        const uuid = await service.create(ctx, content(), 1);
        const [edit, publish] = await Promise.all([
            code(service.updateDraft(ctx, uuid, 1, content({ name: 'Edited' }))),
            code(service.publish(ctx, uuid, 1, 2)),
        ]);
        const [row] = await rows();
        if (publish === 'ok') {
            expect([edit, row.name, row.status]).toEqual([
                'NOT_DRAFT',
                'Volume bonus',
                'published',
            ]);
        } else {
            expect([publish, edit, row.status]).toEqual(['STALE', 'ok', 'draft']);
        }
    });

    it('retires the whole template once and can start a new version from it', async () => {
        const first = await published();
        await service.newVersion(ctx, first, 1);
        await service.retire(ctx, first);
        expect((await rows()).map(r => r.status)).toEqual(['retired', 'retired']);
        expect(await code(service.retire(ctx, first))).toBe('ALREADY_RETIRED');
        await service.newVersion(ctx, first, 1);
        expect((await rows()).map(r => r.status)).toEqual(['retired', 'retired', 'draft']);
    });

    it('hides drafts from a reader without the settings right', async () => {
        const first = await published();
        const draft = await service.newVersion(ctx, first, 1);
        expect((await reads.list(ctx, false)).map(t => [t.version, t.status])).toEqual([
            [1, 'published'],
        ]);
        expect((await reads.list(ctx, true)).map(t => [t.version, t.status])).toEqual([
            [2, 'draft'],
        ]);
        expect(await reads.one(ctx, draft, false)).toBeNull();
        expect((await reads.one(ctx, first, false))?.versions).toHaveLength(1);
    });

    it('keeps the progressive method over a new version and only for an agreement on turnover', async () => {
        await seed.seed(ctx);
        const [seeded] = await db.query(
            `SELECT uuid FROM rebate_template WHERE key = 'rebate-turnover-progressive'`,
        );
        const next = await service.newVersion(ctx, seeded.uuid, 1);
        await service.updateDraft(ctx, next, 1, content({ allowedRoles: [] }));
        const [row] = await db.query(`SELECT definition FROM rebate_template WHERE uuid = $1`, [
            next,
        ]);
        expect(row.definition.scaleMethod).toBe('progressive');
        await service.updateDraft(
            ctx,
            next,
            2,
            content({ allowedRoles: [], documentKinds: ['rebate-program'] }),
        );
        expect(await code(service.publish(ctx, next, 3, 1))).toBe('INVALID');
    });

    it('seeds the catalog once, also when started twice together, and keeps what people edited', async () => {
        await db.query(
            `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
             VALUES (gen_random_uuid(), 'rebate-turnover', 1, 'rebate.template.turnover', '{"metrics":["turnover"],"intervals":["year"]}', 'published')`,
        );
        await Promise.all([seed.seed(ctx), seed.seed(ctx)]);
        const seeded = await reads.list(ctx, true);
        expect(seeded).toHaveLength(15);
        expect(new Set(seeded.map(t => t.number)).size).toBe(15);
        const old = seeded.find(t => t.key === 'rebate-turnover');
        expect(old).toMatchObject({ intervals: ['year'], documentKinds: ['rebate-agreement'] });
        await seed.seed(ctx);
        expect(await reads.list(ctx, true)).toHaveLength(15);
    });
});

describe('published templates for a document kind', () => {
    it('offers no money goal kinds on the kilogram program template', async () => {
        await seed.seed(ctx);
        const [row] = await db.query(
            `SELECT definition -> 'goalKinds' AS kinds FROM rebate_template WHERE key = 'rebate-program-volume'`,
        );
        expect(row.kinds).toEqual(['threshold']);
    });

    it('lists the published version only, for its own kinds', async () => {
        const first = await published();
        const draft = await service.newVersion(ctx, first, 1);
        const found = await reads.published(ctx, 'rebate-agreement');
        expect(found.map(t => t.uuid)).toContain(first);
        expect(found.map(t => t.uuid)).not.toContain(draft);
        expect(found.every(t => t.fieldRules.length > 0)).toBe(true);
        expect(await reads.published(ctx, 'marketing-activity')).toEqual([]);
    });
});
