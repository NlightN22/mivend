#!/usr/bin/env node
// Compares the contract each consumed service exposes with the version mivend last reviewed
// (infrastructure/service-contracts.json); the comparison logic is packages/shared/src/service-contract-drift.ts.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'packages/shared/package.json'));
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) =>
    module._compile(
        ts.transpileModule(readFileSync(filename, 'utf-8'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        }).outputText,
        filename,
    );
const drift = require(path.join(root, 'packages/shared/src/service-contract-drift.ts'));
const registry = JSON.parse(
    readFileSync(path.join(root, 'infrastructure/service-contracts.json'), 'utf-8'),
);

async function getText(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.text();
}

const probes = {
    async 'openapi-path'(entry) {
        const base = process.env.SEARCH_SERVICE_URL;
        if (!base) return { observed: null, detail: 'SEARCH_SERVICE_URL not set' };
        const doc = JSON.parse(await getText(`${base.replace(/\/$/, '')}/docs-json`));
        return { observed: drift.openApiPathFingerprint(doc, entry.path) };
    },
    async 'git-tag'() {
        const repo = process.env.ANALYTICS_CONTRACTS_REPO;
        if (!repo)
            return { observed: null, detail: 'ANALYTICS_CONTRACTS_REPO (owner/name) not set' };
        const tags = JSON.parse(
            await getText(`https://api.github.com/repos/${repo}/tags?per_page=100`),
        );
        return { observed: drift.latestSemverTag(tags.map(t => t.name)) };
    },
    async 'json-field'(entry) {
        const url = process.env[entry.urlEnv];
        if (!url) return { observed: null, detail: `${entry.urlEnv} not set` };
        const value = JSON.parse(await getText(url))[entry.field];
        return { observed: typeof value === 'string' ? value : null };
    },
};

const results = [];
for (const [service, entry] of Object.entries(registry)) {
    let probed;
    try {
        probed = await probes[entry.probe](entry);
    } catch (error) {
        probed = { observed: null, detail: String(error.message ?? error) };
    }
    results.push(
        drift.compareContract(service, entry.pinned, probed.observed, probed.detail ?? ''),
    );
}
for (const r of results) {
    console.log(
        `${r.status.toUpperCase().padEnd(10)}${r.service}  pinned=${r.pinned ?? '-'}  observed=${r.observed ?? '-'}  ${r.detail}`,
    );
}
console.log(
    `${results.filter(r => r.status === 'unchecked').length} of ${results.length} services unchecked`,
);
process.exit(results.some(r => r.status === 'drift') ? 1 : 0);
