import { randomBytes } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { startEchoOrderMetricsServer } from '@mivend/plugin-analytics';
import {
    buildClientSchema,
    getIntrospectionQuery,
    lexicographicSortSchema,
    printSchema,
    type IntrospectionQuery,
} from 'graphql';
import { createTestObjectBucket } from 'shared';

import { accessServerEnv } from './server-env';
import { createVhost, deleteVhost } from './rabbit-vhost';
import { startServer } from './server-process';
import { createDatabase, dropDatabase, testDbConnection } from './test-database';
import { startWorkStub } from './work-stub';

const REPO_ROOT = resolve(__dirname, '../../../../../..');
const LOG_DIR = resolve(__dirname, '../../../../.access-test');

// Optional schema extensions are switched on here so the snapshot holds every field a contour can expose.
const OPTIONAL_SCHEMA_ENV = {
    OIDC_ISSUER_URL: 'http://127.0.0.1:9/oidc',
    OIDC_CLIENT_ID: 'schema-snapshot',
    OIDC_CLIENT_SECRET: 'schema-snapshot',
    OIDC_REDIRECT_URI: 'http://127.0.0.1:9/oidc/callback',
};

const TARGETS = [
    { api: 'admin-api', file: 'packages/manager/schema/admin-api.graphql' },
    { api: 'shop-api', file: 'packages/storefront/schema/shop-api.graphql' },
] as const;

async function sdl(baseUrl: string, api: string): Promise<string> {
    const response = await fetch(`${baseUrl}/${api}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: getIntrospectionQuery() }),
    });
    const body = (await response.json()) as { data?: IntrospectionQuery; errors?: unknown };
    if (!body.data) throw new Error(`${api} introspection failed: ${JSON.stringify(body.errors)}`);
    return printSchema(lexicographicSortSchema(buildClientSchema(body.data))) + '\n';
}

async function main(): Promise<void> {
    const name = `access_schema_${Date.now()}_${process.pid}`;
    const db = testDbConnection();
    mkdirSync(LOG_DIR, { recursive: true });
    const cleanups: Array<() => Promise<void>> = [];
    try {
        await createDatabase(name);
        cleanups.push(() => dropDatabase(name));
        const rabbitUrl = await createVhost(name);
        cleanups.push(() => deleteVhost(name));
        const bucket = await createTestObjectBucket(name);
        cleanups.push(() => bucket.remove());
        const analyticsKey = randomBytes(12).toString('hex');
        const analyticsKeyFile = resolve(LOG_DIR, `analytics-${name}.key`);
        writeFileSync(analyticsKeyFile, analyticsKey);
        const analytics = await startEchoOrderMetricsServer(analyticsKey);
        cleanups.push(async () => {
            await analytics.stop();
            rmSync(analyticsKeyFile, { force: true });
        });
        const workKey = randomBytes(12).toString('hex');
        const work = await startWorkStub(workKey);
        cleanups.push(work.stop);
        const env = {
            ...accessServerEnv({
                name,
                importToken: randomBytes(24).toString('hex'),
                db,
                rabbitUrl,
                objectStoreEnv: bucket.env,
                analyticsAddress: analytics.address,
                analyticsKeyFile,
                workUrl: work.url,
                workKey,
            }),
            ...OPTIONAL_SCHEMA_ENV,
        };
        const server = await startServer(env, resolve(LOG_DIR, 'schema-snapshot-server.log'));
        cleanups.push(server.stop);
        for (const { api, file } of TARGETS) {
            const target = resolve(REPO_ROOT, file);
            mkdirSync(resolve(target, '..'), { recursive: true });
            writeFileSync(target, await sdl(server.baseUrl, api));
            console.log(`wrote ${file}`);
        }
    } finally {
        for (const cleanup of cleanups.reverse()) await cleanup().catch(console.error);
    }
}

main().then(
    () => process.exit(0),
    error => {
        console.error(error);
        process.exit(1);
    },
);
