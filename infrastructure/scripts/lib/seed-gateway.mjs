// Seed records in the legacy batch shape go in through the product: ERP messages in the inbox, the Admin API, a few local SQL steps.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { catalogHandlers } from './seed-gateway-catalog.mjs';
import { customerHandlers } from './seed-gateway-customers.mjs';
import { financeHandlers } from './seed-gateway-finance.mjs';

// Found from the working directory so the module also loads where import.meta is unavailable (the Playwright runner).
function findRepoRoot(from) {
    for (let dir = resolve(from); ; dir = dirname(dir)) {
        if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
        if (dirname(dir) === dir) throw new Error('Repository root not found');
    }
}
const REPO_ROOT = findRepoRoot(process.cwd());
const CONTAINER = process.env.SEED_PG_CONTAINER ?? 'docker-postgres-central-1';

export function createGateway({ baseUrl, adminUser, adminPass }) {
    const database = process.env.SEED_DB_NAME ?? process.env.E2E_DB_NAME ?? 'mivend_central';
    let cookie;

    async function admin(query, variables) {
        if (!cookie) {
            const login = await fetch(`${baseUrl}/admin-api`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: 'mutation($u: String!, $p: String!) { login(username: $u, password: $p) { __typename } }',
                    variables: { u: adminUser, p: adminPass },
                }),
            });
            cookie = (login.headers.get('set-cookie') ?? '')
                .split(',')
                .map(c => c.split(';')[0].trim())
                .join('; ');
        }
        const res = await fetch(`${baseUrl}/admin-api`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ query, variables }),
        });
        const json = await res.json();
        if (json.errors) throw new Error(json.errors[0].message);
        return json.data;
    }

    function sql(statement) {
        return execFileSync(
            'docker',
            [
                'exec',
                '-i',
                CONTAINER,
                'psql',
                '-U',
                'postgres',
                '-d',
                database,
                '-v',
                'ON_ERROR_STOP=1',
                '-At',
            ],
            { input: statement, encoding: 'utf8' },
        ).trim();
    }

    // Writes the messages into the inbox and waits until the contour's worker has applied them.
    function deliver(messages, allowNoop = false) {
        if (messages.length === 0) return;
        // A later run is a newer version of the same entity, so the exchange applies it.
        const version = String(Date.now());
        const versioned = messages.map(m => ({ version, ...m }));
        const connection = {
            ...(process.env.TEST_DB_HOST ? { host: process.env.TEST_DB_HOST } : {}),
            ...(process.env.TEST_DB_PORT ? { port: Number(process.env.TEST_DB_PORT) } : {}),
        };
        const result = spawnSync(
            'pnpm',
            [
                '--filter',
                'server',
                'exec',
                'ts-node',
                '--transpile-only',
                'src/__tests__/seed-delivery/cli.ts',
            ],
            {
                cwd: REPO_ROOT,
                input: JSON.stringify({ database, connection, messages: versioned, allowNoop }),
                encoding: 'utf8',
            },
        );
        if (result.status !== 0)
            throw new Error(`Inbox delivery failed: ${result.stderr || result.stdout}`);
    }

    // Settles filed grant requests through the approvals service's own result handler (a process with the server's modules, so it is slow).
    function applyApprovals(grants) {
        if (grants.length === 0) return;
        const result = spawnSync(
            'pnpm',
            [
                '--filter',
                'server',
                'exec',
                'ts-node',
                '--transpile-only',
                'src/__tests__/seed-delivery/approval-cli.ts',
            ],
            { cwd: REPO_ROOT, input: JSON.stringify({ database, grants }), encoding: 'utf8' },
        );
        if (result.status !== 0)
            throw new Error(`Approval results failed: ${result.stderr || result.stdout}`);
    }

    const context = {
        admin,
        sql,
        deliver,
        applyApprovals,
        cookie: () => cookie,
        repoRoot: REPO_ROOT,
        baseUrl,
        state: { branchErpIds: new Map() },
    };
    const handlers = {
        ...catalogHandlers,
        ...customerHandlers,
        ...financeHandlers,
    };

    return {
        admin,
        sql,
        deliver,
        context,
        async postBatch(_exchangeId, records) {
            const errors = [];
            let processed = 0;
            for (const run of runsOf(records)) {
                const handler = handlers[run.type];
                if (!handler) {
                    errors.push({
                        index: run.start,
                        message: `No product path for record type ${run.type}`,
                    });
                    continue;
                }
                try {
                    await handler(run.records, context);
                    processed += run.records.length;
                } catch (error) {
                    errors.push({
                        index: run.start,
                        message: `${run.type}: ${String(error.message ?? error)}${error.cause ? ` (cause: ${String(error.cause.code ?? error.cause.message ?? error.cause)})` : ''}`,
                    });
                }
            }
            if (errors.length > 0) throw new Error(errors.map(e => e.message).join('; '));
            return { status: 'done', processed, failed: 0, errors };
        },
    };
}

// Consecutive records of one type go through their handler together, in the order they were given.
function runsOf(records) {
    const runs = [];
    records.forEach((record, index) => {
        const last = runs[runs.length - 1];
        if (last && last.type === record.type) last.records.push(record.data);
        else runs.push({ type: record.type, start: index, records: [record.data] });
    });
    return runs;
}
