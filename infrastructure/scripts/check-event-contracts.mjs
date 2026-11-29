#!/usr/bin/env node
// Fails when the pinned @nlightn22/event-contracts lags behind the registry or exports a stream
// that is neither handled nor ignored; the comparison itself lives in erp-integration's contract-drift-check.ts.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = path.resolve(__dirname, '../../packages/plugins/erp-integration');
const PACKAGE_NAME = '@nlightn22/event-contracts';

const require = createRequire(path.join(PLUGIN_DIR, 'package.json'));
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) =>
    module._compile(
        ts.transpileModule(readFileSync(filename, 'utf-8'), {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                esModuleInterop: true,
            },
        }).outputText,
        filename,
    );
const load = file => require(path.join(PLUGIN_DIR, 'src', file));

function readPinnedVersion() {
    const pkg = JSON.parse(readFileSync(path.join(PLUGIN_DIR, 'package.json'), 'utf-8'));
    const raw = pkg.dependencies?.[PACKAGE_NAME];
    if (!raw) {
        console.error(`${PACKAGE_NAME} not found in ${PLUGIN_DIR}/package.json dependencies`);
        process.exit(1);
    }
    return raw.replace(/^[\^~]/, '');
}

// EVENT_CONTRACTS_REGISTRY points the scope at another registry, to rehearse an unreachable one.
function registryOverride() {
    const url = process.env.EVENT_CONTRACTS_REGISTRY;
    return url ? [`--${PACKAGE_NAME.split('/')[0]}:registry=${url}`] : [];
}

function fetchLatestVersion() {
    try {
        const latest = execFileSync(
            'pnpm',
            ['view', PACKAGE_NAME, 'version', ...registryOverride()],
            {
                cwd: PLUGIN_DIR,
                encoding: 'utf-8',
                stdio: ['ignore', 'pipe', 'pipe'],
            },
        ).trim();
        return { latest: latest || null, registryError: latest ? null : 'empty answer' };
    } catch (err) {
        return {
            latest: null,
            registryError:
                String(err.stderr || err.message)
                    .split('\n')
                    .find(line => line.trim() && !line.startsWith('[WARN]')) ?? 'no answer',
        };
    }
}

const { evaluateContractDrift } = load('contract-drift-check.ts');
const { CONTRACT_VERSION, listContractStreams } = load('contract-streams.ts');
const { IGNORED_CONTRACT_STREAMS } = load('ignored-contract-streams.ts');
const { ALL_INBOUND_STREAMS } = load('types.ts');

const pinned = readPinnedVersion();
const result = evaluateContractDrift({
    pinned,
    installed: CONTRACT_VERSION,
    ...fetchLatestVersion(),
    ci: process.env.CI === 'true',
    contractStreams: listContractStreams(),
    handledStreams: ALL_INBOUND_STREAMS,
    ignoredStreams: Object.keys(IGNORED_CONTRACT_STREAMS),
});

result.warnings.forEach(message => console.warn(`WARN: ${message}`));
result.errors.forEach(message => console.error(`FAIL: ${message}`));
if (result.exitCode === 0)
    console.log(`${PACKAGE_NAME}@${pinned} is current and every stream is classified.`);
process.exit(result.exitCode);
