import { randomBytes } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { startEchoOrderMetricsServer } from '@mivend/plugin-analytics';
import { createTestObjectBucket, type TestObjectBucket } from 'shared';
import type { TestProject } from 'vitest/node';

import { runAccessSeed } from '../seed/run-seed';
import type { SeedIds } from '../seed/seed-ids';
import { accessServerEnv } from './server-env';
import { startWorkStub } from './work-stub';
import { createVhost, deleteVhost } from './rabbit-vhost';
import { startPdfWorker, startServer } from './server-process';
import { ACCESS_PREFIX, sweepStaleRuns } from './stale-sweep';
import { createDatabase, dropDatabase, testDbConnection } from './test-database';

declare module 'vitest' {
    export interface ProvidedContext {
        accessBaseUrl: string;
        accessSeed: SeedIds;
        accessServerEnv: Record<string, string>;
        accessDatabase: string;
        workStubUrl: string;
    }
}

const LOG_DIR = resolve(__dirname, '../../../../.access-test');

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
    await sweepStaleRuns();
    const name = `${ACCESS_PREFIX}${Date.now()}_${process.pid}`;
    const importToken = randomBytes(24).toString('hex');
    const db = testDbConnection();
    mkdirSync(LOG_DIR, { recursive: true });
    await createDatabase(name);
    const rabbitUrl = await createVhost(name);
    const buckets: TestObjectBucket[] = [];
    let stop = async (): Promise<void> => {};
    let stopWorker = async (): Promise<void> => {};
    let stopAnalytics = async (): Promise<void> => {};
    let stopWorkStub = async (): Promise<void> => {};
    const teardown = async (): Promise<void> => {
        const errors: unknown[] = [];
        const steps = [
            stopAnalytics,
            stopWorkStub,
            stopWorker,
            stop,
            () => deleteVhost(name),
            () => dropDatabase(name),
            async () => {
                for (const bucket of buckets) await bucket.remove();
            },
        ];
        for (const step of steps) {
            try {
                await step();
            } catch (error) {
                errors.push(error);
            }
        }
        if (errors.length > 0) throw errors[0];
    };
    try {
        buckets.push(await createTestObjectBucket(name));
        const analyticsKey = randomBytes(12).toString('hex');
        const analyticsKeyFile = resolve(LOG_DIR, `analytics-${name}.key`);
        writeFileSync(analyticsKeyFile, analyticsKey);
        const analytics = await startEchoOrderMetricsServer(analyticsKey);
        stopAnalytics = async () => {
            await analytics.stop();
            rmSync(analyticsKeyFile, { force: true });
        };
        const workKey = randomBytes(12).toString('hex');
        const workStub = await startWorkStub(workKey);
        stopWorkStub = workStub.stop;
        const env = accessServerEnv({
            name,
            importToken,
            db,
            rabbitUrl,
            objectStoreEnv: buckets[0].env,
            analyticsAddress: analytics.address,
            analyticsKeyFile,
            workUrl: workStub.url,
            workKey,
        });
        const server = await startServer(env, resolve(LOG_DIR, 'server.log'));
        stop = server.stop;
        stopWorker = startPdfWorker(env, resolve(LOG_DIR, 'worker.log'));
        project.provide('accessBaseUrl', server.baseUrl);
        project.provide('accessServerEnv', env);
        project.provide('accessDatabase', name);
        project.provide('workStubUrl', workStub.url);
        project.provide('accessSeed', await runAccessSeed(server.baseUrl, importToken, name));
    } catch (error) {
        await teardown();
        throw error;
    }
    return teardown;
}
