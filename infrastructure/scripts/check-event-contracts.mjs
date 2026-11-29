#!/usr/bin/env node
// Fails when the pinned @nlightn22/event-contracts lags behind the registry or exports a stream
// that is neither handled nor ignored; the comparison itself lives in erp-integration's contract-drift-check.ts.

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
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

const REGISTRY_URL = 'https://npm.pkg.github.com';
const AUTH_KEY = '//npm.pkg.github.com/:_authToken';

// pnpm 10 refuses to print auth settings, so read the user-level .npmrc that `pnpm config set` writes.
function registryToken() {
    try {
        const file = process.env.NPM_CONFIG_USERCONFIG || path.join(homedir(), '.npmrc');
        const line = readFileSync(file, 'utf-8')
            .split('\n')
            .find(row => row.startsWith(`${AUTH_KEY}=`));
        const token = line?.slice(AUTH_KEY.length + 1).trim();
        return token && !token.startsWith('$') ? token : null;
    } catch {
        return null;
    }
}

async function fetchLatestVersion() {
    try {
        const token = registryToken();
        const res = await fetch(`${REGISTRY_URL}/${PACKAGE_NAME.replace('/', '%2f')}`, {
            headers: token ? { authorization: `Bearer ${token}` } : {},
            signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) return { latest: null, registryError: `registry answered HTTP ${res.status}` };
        const latest = (await res.json())['dist-tags']?.latest ?? null;
        return { latest, registryError: latest ? null : 'no latest tag' };
    } catch (err) {
        return { latest: null, registryError: String(err.message ?? err) };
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
    ...(await fetchLatestVersion()),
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
