import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { failLostJobs } from '../../../lost-sweep-recovery';

const { schema, extra } = testSchemaOptions('erp_integration_lost_sweeps');
let dataSource: DataSource;
const connection = (): Parameters<typeof failLostJobs>[0] =>
    ({ getRepository: () => dataSource.getRepository('Channel') }) as never;
const ctx = {} as never;
const QUEUE = 'apply-collection-filters';
const processStart = new Date('2026-12-17T15:00:00Z');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
        synchronize: false,
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE TABLE channel (id serial PRIMARY KEY)`);
    await dataSource.query(
        `CREATE TABLE job_record (id serial PRIMARY KEY, "queueName" varchar NOT NULL, state varchar NOT NULL,
         "isSettled" boolean NOT NULL DEFAULT false, "startedAt" timestamp, "settledAt" timestamp, error varchar)`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(`TRUNCATE job_record RESTART IDENTITY`);
});

const insert = (queue: string, state: string, startedAt: string | null): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO job_record ("queueName", state, "startedAt") VALUES ($1, $2, $3)`,
        [queue, state, startedAt],
    );
const rows = (): Promise<
    Array<{
        id: number;
        state: string;
        isSettled: boolean;
        settledAt: Date | null;
        error: string | null;
    }>
> =>
    dataSource.query(
        `SELECT id, state, "isSettled", "settledAt", error FROM job_record ORDER BY id`,
    );

describe('failLostJobs (real Postgres)', () => {
    it('fails a RUNNING job started before this process and settles it', async () => {
        await insert(QUEUE, 'RUNNING', '2026-12-17 14:59:30');
        expect(await failLostJobs(connection(), ctx, QUEUE, processStart)).toEqual(['1']);
        const [job] = await rows();
        expect(job).toMatchObject({
            state: 'FAILED',
            isSettled: true,
            error: 'Lost at a worker restart',
        });
        expect(job.settledAt).not.toBeNull();
    });

    it('leaves a job started by this process, other states and other queues alone', async () => {
        await insert(QUEUE, 'RUNNING', '2026-12-17 15:00:05');
        await insert(QUEUE, 'PENDING', null);
        await insert(QUEUE, 'COMPLETED', '2026-12-17 14:00:00');
        await insert('send-email', 'RUNNING', '2026-12-17 14:00:00');
        expect(await failLostJobs(connection(), ctx, QUEUE, processStart)).toEqual([]);
        expect((await rows()).map(r => r.state)).toEqual([
            'RUNNING',
            'PENDING',
            'COMPLETED',
            'RUNNING',
        ]);
    });

    it('is the same under another session time zone and is idempotent', async () => {
        await insert(QUEUE, 'RUNNING', '2026-12-17 14:59:30');
        await dataSource.query(`SET TIME ZONE 'Asia/Krasnoyarsk'`);
        expect(await failLostJobs(connection(), ctx, QUEUE, processStart)).toEqual(['1']);
        expect(await failLostJobs(connection(), ctx, QUEUE, processStart)).toEqual([]);
        await dataSource.query(`SET TIME ZONE 'UTC'`);
    });
});
