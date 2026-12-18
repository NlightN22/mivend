import { spawnSync, type ChildProcess } from 'child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';

import { startEchoOrderMetricsServer, type EchoOrderMetricsServer } from '@mivend/plugin-analytics';
import { createVhost, deleteVhost } from '../access/harness/rabbit-vhost';
import { stopGroup } from '../access/harness/server-process';
import { cloneDatabase, createDatabase, dropDatabase } from '../access/harness/test-database';
import { builtMode, ensureBuilt } from './built-artifacts';
import { killRecordedGroups, recordGroups, sweepLeftovers } from './leftovers';
import {
    assertPortsFree,
    runForeground,
    spawnBackend,
    spawnMockOidcProvider,
    spawnPortal,
    waitForPortal,
    waitForMockOidcProvider,
    waitForServer,
} from './processes';
import { cloneIndices, deleteIndices } from './search-indices';
import { buildTemplate } from './template-build';
import { findTemplate, sweepTemplates, templateName } from './template';
import { watchStack } from './watchdog';
import {
    E2E_AUTH_DIR,
    E2E_LOCK_FILE,
    E2E_PORTS,
    E2E_PORT_OFFSET,
    E2E_PREFIX,
    STACK_DIR,
    localContourEnv,
    serverEnv,
    testRunEnv,
} from './stack-env';

// Usage: run.ts <command...>. Boots a throwaway e2e stack, seeds it, runs the command, tears down.
const command = process.argv.slice(2);
const base = localContourEnv();
const name = `${E2E_PREFIX}${Date.now()}${E2E_PORT_OFFSET ? `_p${E2E_PORT_OFFSET}` : ''}`;
const followerShard = E2E_PORT_OFFSET > 0;
const children: ChildProcess[] = [];
// E2E_TEMPLATE=0 seeds every stack from scratch instead of copying the seeded template database.
const useTemplate = process.env.E2E_TEMPLATE !== '0';
let seededOrder: string | undefined;
let analyticsDouble: EchoOrderMetricsServer | undefined;
let foreground: ChildProcess | undefined;
const elapsed = (since: number): string => `${((Date.now() - since) / 1000).toFixed(0)}s`;

function track(...spawned: ChildProcess[]): void {
    children.push(...spawned);
    record();
}

function record(): void {
    const all = foreground ? [...children, foreground] : children;
    recordGroups(all.map(c => c.pid).filter((pid): pid is number => pid !== undefined));
}

let tornDown: Promise<void> | undefined;
const teardown = (): Promise<void> => (tornDown ??= stopAndDrop());

const TEMPLATE_WAIT_MS = 30 * 60_000;
const RUN_TIMEOUT_MS = Number(process.env.E2E_RUN_TIMEOUT_MIN ?? 30) * 60_000;

async function stopAndDrop(): Promise<void> {
    const steps = [
        () => (foreground ? stopGroup(foreground) : Promise.resolve()),
        () => Promise.all(children.map(stopGroup)),
        () => analyticsDouble?.stop() ?? Promise.resolve(),
        () => deleteVhost(name),
        () => dropDatabase(name),
        () => deleteIndices(base, `${name}-`),
        async () => rmSync(resolve(STACK_DIR, `analytics-${name}.key`), { force: true }),
        async () =>
            rmSync(resolve(STACK_DIR, `analytics-${name}.sales-lines.json`), { force: true }),
        async () => rmSync(E2E_AUTH_DIR, { recursive: true, force: true }),
    ];
    for (const step of steps) await step().catch(error => console.error('e2e teardown:', error));
    killRecordedGroups();
}

async function createSeededDatabase(): Promise<void> {
    if (!useTemplate) return createDatabase(name);
    const template = templateName();
    if (!followerShard) await sweepTemplates(base, template);
    let meta = await findTemplate(template);
    // Follower shards never build or sweep: the first shard owns the template and the shared cleanup.
    for (let waited = 0; followerShard && !meta && waited < TEMPLATE_WAIT_MS; waited += 5_000) {
        await new Promise(done => setTimeout(done, 5_000));
        meta = await findTemplate(template);
    }
    if (!meta && followerShard)
        throw new Error(`e2e template ${template} did not appear within the wait`);
    if (!meta) {
        await buildTemplate(base, template, track);
        children.length = 0;
        record();
        meta = await findTemplate(template);
    }
    if (!meta) throw new Error(`e2e template ${template} is missing after its build`);
    await cloneDatabase(name, template);
    await cloneIndices(base, `${template}-`, `${name}-`);
    seededOrder = JSON.stringify(meta.order);
}

async function bootAndSeed(): Promise<void> {
    const started = Date.now();
    await assertPortsFree();
    await createSeededDatabase();
    const analyticsKey = `e2e-${name}`;
    const analyticsKeyFile = resolve(STACK_DIR, `analytics-${name}.key`);
    writeFileSync(analyticsKeyFile, analyticsKey);
    analyticsDouble = await startEchoOrderMetricsServer(
        analyticsKey,
        resolve(STACK_DIR, `analytics-${name}.sales-lines.json`),
    );
    const env = serverEnv(base, name, await createVhost(name), {
        address: analyticsDouble.address,
        keyFile: analyticsKeyFile,
    });
    const mockOidc = spawnMockOidcProvider();
    const backend = spawnBackend(env);
    const portals = [
        spawnPortal('storefront', E2E_PORTS.storefront),
        spawnPortal('manager', E2E_PORTS.manager),
    ];
    track(mockOidc, ...backend, ...portals);
    await waitForMockOidcProvider(mockOidc);
    await waitForServer(backend[0]);
    console.log(`e2e stack: server up on :${E2E_PORTS.server} after ${elapsed(started)}`);
    if (!seededOrder) {
        const seeded = Date.now();
        const seedCode = await runForeground(['node', 'infrastructure/scripts/seed-erp.mjs'], {
            PORT: String(E2E_PORTS.server),
            SEED_DB_NAME: name,
        });
        if (seedCode !== 0) throw new Error(`seed-erp.mjs exited with ${seedCode}`);
        console.log(`e2e stack: seeded in ${elapsed(seeded)}`);
    }
    await waitForPortal(portals[0], 'storefront', E2E_PORTS.storefront);
    await waitForPortal(portals[1], 'manager', E2E_PORTS.manager);
    console.log(`e2e stack: ready after ${elapsed(started)} (database ${name}, logs ${STACK_DIR})`);
}

async function main(): Promise<number> {
    if (command.length === 0) throw new Error('Usage: run.ts <command...>');
    process.env.TEST_DB_HOST = base.DB_HOST;
    process.env.TEST_DB_PORT = base.DB_PORT;
    process.env.TEST_DB_USER = base.DB_USERNAME;
    process.env.TEST_DB_PASSWORD = base.DB_PASSWORD;
    process.env.RABBITMQ_URL = base.RABBITMQ_URL;
    // The sweep drops every prefixed database, so it must never run beside another live run.
    if (spawnSync('flock', ['-n', E2E_LOCK_FILE, 'true']).status === 0)
        throw new Error(`run.ts must run under flock ${E2E_LOCK_FILE}; use the make e2e-* targets`);
    mkdirSync(STACK_DIR, { recursive: true });
    const sweepMarker = process.env.E2E_SWEEP_MARKER;
    if (followerShard) {
        for (let waited = 0; sweepMarker && !existsSync(sweepMarker); waited += 2_000) {
            if (waited > TEMPLATE_WAIT_MS)
                throw new Error('the first shard never finished its sweep');
            await new Promise(done => setTimeout(done, 2_000));
        }
    } else if (!sweepMarker || !existsSync(sweepMarker)) {
        await sweepLeftovers(base);
        if (sweepMarker) writeFileSync(sweepMarker, String(Date.now()));
    }
    try {
        if (builtMode) {
            const built = Date.now();
            await ensureBuilt(followerShard, TEMPLATE_WAIT_MS);
            console.log(`e2e stack: artifacts ready after ${elapsed(built)}`);
        }
        await bootAndSeed();
        let failure: string | undefined;
        let stopWatch = (): void => undefined;
        const code = await runForeground(
            command,
            {
                ...testRunEnv(base, name),
                ...(seededOrder ? { E2E_SEEDED_ORDER: seededOrder } : {}),
            },
            child => {
                foreground = child;
                record();
                stopWatch = watchStack(children, RUN_TIMEOUT_MS, reason => {
                    failure = reason;
                    console.error(`e2e stack: ${reason}; stopping the test run`);
                    void stopGroup(child);
                });
            },
        );
        stopWatch();
        return failure ? 1 : code;
    } finally {
        await teardown();
    }
}

// A dead parent closes our stdout; an EPIPE must not abort teardown halfway.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => undefined);

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(signal, () => void teardown().finally(() => process.exit(130)));

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
