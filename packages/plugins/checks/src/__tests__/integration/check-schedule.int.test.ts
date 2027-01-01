import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CheckPolicyService } from '../../check-policy.service';
import { CheckRegistry } from '../../check-registry';
import { CheckScheduleService } from '../../check-schedule.service';
import { CheckStaleRequestWriter } from '../../check-stale-request.writer';
import { ChecksService, strongestConsequence } from '../../checks.service';
import type { CheckProvider } from '../../registry-types';
import {
    Branch,
    CheckPolicy,
    CheckPolicyHistory,
    CheckResult,
    CheckStaleRequest,
    mirrors,
} from './checks-mirrors';

const ctx = { activeUserId: 'user-1' } as unknown as RequestContext;
const { schema, extra } = testSchemaOptions('checks_schedule');
const published: unknown[] = [];

let dataSource: DataSource;
let policies: CheckPolicyService;
let schedules: CheckScheduleService;
let checks: ChecksService;

const provider = (
    code: string,
    subjectType: string,
    stages: string[],
    hard = false,
): CheckProvider<unknown> => ({
    code,
    subjectType,
    stages,
    description: 'demo',
    hard,
    evaluate: async () => [{ severity: 'warning', facts: {}, messageKey: 'demo.short' }],
});

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Branch, CheckPolicy, CheckPolicyHistory, CheckResult, CheckStaleRequest],
        synchronize: true,
    });
    await dataSource.initialize();
    const base = createTestConnection(dataSource);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: unknown, entity: { name: string } | string) =>
            base.getRepository(
                c as never,
                typeof entity === 'string' ? entity : (mirrors[entity.name] as never),
            ),
    } as unknown as TransactionalConnection;

    const registry = new CheckRegistry();
    const definition = (type: string, stages: string[], allowed: string[]) =>
        registry.registerSubjectType({
            type,
            stages,
            allowedConsequences: allowed as never,
            stageConsequences: type === 'mixed' ? { b: ['warn'] } : undefined,
            loadSubject: async () => ({}),
            lockKey: ref => `${type}:${ref}`,
            visibleSubjectIds: async (_c, ids) => new Set(ids),
        });
    definition('thing', ['draft', 'pre-reserve'], ['info', 'warn', 'hold', 'block']);
    definition('mixed', ['a', 'b'], ['info', 'block']);
    registry.registerCheck(provider('demo.soft', 'thing', ['draft', 'pre-reserve']));
    registry.registerCheck(provider('demo.hard', 'thing', ['draft', 'pre-reserve'], true));
    registry.registerCheck({
        ...provider('demo.mixed', 'mixed', ['a', 'b']),
        defaultConsequence: 'info',
    });

    const writer = new CheckStaleRequestWriter(connection);
    const eventBus = { publish: published.push.bind(published) } as never;
    policies = new CheckPolicyService(connection, registry, eventBus, writer);
    schedules = new CheckScheduleService(connection, registry, policies, eventBus, writer);
    checks = new ChecksService(connection, registry, policies);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    published.length = 0;
    await dataSource.query(
        'TRUNCATE check_result, check_stale_request, check_policy_history, check_policy, branch RESTART IDENTITY',
    );
    await dataSource.query(`INSERT INTO branch ("erpId", name) VALUES ('e-1', 'One')`);
    vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
    vi.useRealTimers();
});

const on = (year: number, month: number, day: number): void =>
    void vi.setSystemTime(new Date(year, month - 1, day, 12, 0, 0));

const blockPolicy = (): Promise<unknown> =>
    policies.update(ctx, {
        checkCode: 'demo.soft',
        stage: 'draft',
        consequence: 'block',
        enabled: true,
    });

const strongest = async (subject: string): Promise<string | null> => {
    const run = await checks.runChecks(ctx, 'thing', subject, 'draft');
    const own = run.findings.filter(f => f.checkCode === 'demo.soft');
    return own.length ? strongestConsequence(own) : null;
};

describe('check schedule through the real stack', () => {
    it('skips, warns and then blocks on the day each date is reached, in runChecks, resolve and the list', async () => {
        await blockPolicy();
        await schedules.set(ctx, {
            checkCode: 'demo.soft',
            stage: 'draft',
            warnFrom: '2027-02-01',
            blockFrom: '2027-03-01',
        });
        const table: [[number, number, number], string | null, string, boolean][] = [
            [[2027, 1, 31], null, 'notStarted', false],
            [[2027, 2, 1], 'warn', 'warnOnly', true],
            [[2027, 2, 28], 'warn', 'warnOnly', true],
            [[2027, 3, 1], 'block', 'inForce', true],
        ];
        for (const [[y, m, d], run, state, enabled] of table) {
            on(y, m, d);
            expect(await strongest(`s-${y}-${m}-${d}`)).toBe(run);
            expect((await policies.resolve(ctx, 'demo.soft', 'draft', null)).enabled).toBe(enabled);
            const listed = (await policies.list(ctx, 'thing')).find(
                r => r.checkCode === 'demo.soft' && r.stage === 'draft',
            );
            expect(listed).toMatchObject({ consequence: 'block', scheduleState: state });
        }
    });

    it('a row without dates behaves as before, and a disabled row with dates stays disabled', async () => {
        on(2027, 2, 10);
        await blockPolicy();
        expect(await strongest('plain')).toBe('block');
        await policies.update(ctx, {
            checkCode: 'demo.soft',
            stage: 'draft',
            consequence: 'block',
            enabled: false,
        });
        await schedules.set(ctx, {
            checkCode: 'demo.soft',
            stage: 'draft',
            warnFrom: '2027-01-01',
            blockFrom: '2027-03-01',
        });
        expect(await strongest('off')).toBeNull();
    });

    it('info stays info in the warning phase', async () => {
        await policies.update(ctx, {
            checkCode: 'demo.soft',
            stage: 'draft',
            consequence: 'info',
            enabled: true,
        });
        await schedules.set(ctx, {
            checkCode: 'demo.soft',
            stage: 'draft',
            blockFrom: '2027-03-01',
        });
        on(2027, 2, 10);
        expect(await strongest('i')).toBe('info');
    });

    it('sets every stage of a check in one call and clears it again', async () => {
        const saved = await schedules.set(ctx, {
            checkCode: 'demo.soft',
            warnFrom: '2027-02-01',
            blockFrom: '2027-03-01',
        });
        expect(saved.map(r => r.stage).sort()).toEqual(['draft', 'pre-reserve']);
        await schedules.set(ctx, { checkCode: 'demo.soft', warnFrom: null, blockFrom: null });
        const rows = await dataSource.query(
            'SELECT "warnFrom", "blockFrom" FROM check_policy WHERE "checkCode" = $1',
            ['demo.soft'],
        );
        expect(rows).toHaveLength(2);
        expect(rows.every((r: { warnFrom: unknown }) => r.warnFrom === null)).toBe(true);
    });

    it('refuses a schedule for a hard control at a gating stage and writes nothing', async () => {
        await expect(
            schedules.set(ctx, {
                checkCode: 'demo.hard',
                stage: 'pre-reserve',
                blockFrom: '2027-03-01',
            }),
        ).rejects.toMatchObject({ extensions: { code: 'CHECK_SCHEDULE_HARD_CONTROL' } });
        await expect(
            schedules.set(ctx, { checkCode: 'demo.hard', blockFrom: '2027-03-01' }),
        ).rejects.toMatchObject({ extensions: { code: 'CHECK_SCHEDULE_HARD_CONTROL' } });
        expect(await dataSource.query('SELECT 1 FROM check_policy')).toHaveLength(0);
        await schedules.set(ctx, {
            checkCode: 'demo.hard',
            stage: 'draft',
            blockFrom: '2027-03-01',
        });
    });

    it('a stage that does not allow warn refuses the whole call before any write', async () => {
        await expect(
            schedules.set(ctx, { checkCode: 'demo.mixed', blockFrom: '2027-03-01' }),
        ).rejects.toMatchObject({ extensions: { code: 'CHECK_SCHEDULE_WARN_NOT_ALLOWED' } });
        expect(await dataSource.query('SELECT 1 FROM check_policy')).toHaveLength(0);
        await schedules.set(ctx, { checkCode: 'demo.mixed', stage: 'b', blockFrom: '2027-03-01' });
    });

    it('refuses reversed dates and an unknown branch', async () => {
        await expect(
            schedules.set(ctx, {
                checkCode: 'demo.soft',
                warnFrom: '2027-03-01',
                blockFrom: '2027-02-01',
            }),
        ).rejects.toMatchObject({ extensions: { code: 'CHECK_SCHEDULE_DATES_REVERSED' } });
        await expect(
            schedules.set(ctx, { checkCode: 'demo.soft', branchId: '99', blockFrom: '2027-03-01' }),
        ).rejects.toThrow(/Unknown branch/);
    });

    it('records the change in the history, marks results stale and announces it once; a repeat is silent', async () => {
        const input = { checkCode: 'demo.soft', stage: 'draft', blockFrom: '2027-03-01' };
        await schedules.set(ctx, input);
        await schedules.set(ctx, input);
        const history = await dataSource.query('SELECT before, after FROM check_policy_history');
        expect(history).toHaveLength(1);
        expect(history[0].before.blockFrom).toBeNull();
        expect(history[0].after.blockFrom).toBe('2027-03-01');
        expect(published).toHaveLength(1);
        expect(await dataSource.query('SELECT 1 FROM check_stale_request')).toHaveLength(1);
    });

    it('a branch schedule is an override that copies the global row; the global row keeps no dates', async () => {
        await blockPolicy();
        await schedules.set(ctx, {
            checkCode: 'demo.soft',
            stage: 'draft',
            branchId: '1',
            blockFrom: '2027-03-01',
        });
        const rows = await dataSource.query(
            'SELECT "branchId", consequence, "blockFrom"::text AS "blockFrom" FROM check_policy ORDER BY "branchId" NULLS FIRST',
        );
        expect(rows).toEqual([
            { branchId: null, consequence: 'block', blockFrom: null },
            { branchId: '1', consequence: 'block', blockFrom: '2027-03-01' },
        ]);
    });

    it('two concurrent first schedule writes end in one row per stage and no error', async () => {
        const input = { checkCode: 'demo.soft', blockFrom: '2027-03-01' };
        await Promise.all([schedules.set(ctx, input), schedules.set(ctx, input)]);
        const rows = await dataSource.query(
            `SELECT stage FROM check_policy WHERE "checkCode" = 'demo.soft' AND "branchId" IS NULL`,
        );
        expect(rows).toHaveLength(2);
    });
});
