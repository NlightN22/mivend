import { ALL_INBOUND_STREAMS } from '@mivend/plugin-erp-integration';
import { describe, expect, it } from 'vitest';

import { topicEnvName, TOPIC_ENV_PREFIX } from '../../integration-kafka-env';
import { codeReads, interpolated, INFRA_CONSUMERS, read } from './env-scan';

const REFERENCE = 'docs/env-variables.md';
const PRODUCTION_COMPOSE = 'infrastructure/docker/docker-compose.yml';
const PRODUCTION_TEMPLATE = 'infrastructure/docker/.env.production.example';
const TEMPLATES = [
    PRODUCTION_TEMPLATE,
    '.env.local.example',
    'apps/server/.env.example',
    'apps/server/.env.central.example',
    'apps/server/.env.branch.example',
    'apps/server/.env.central.staging-integration.example',
];

// Every computed read must be listed here, with its names covered by a pattern below.
const COMPUTED_READERS = [
    'apps/server/src/vendure-config.ts',
    'apps/server/src/integration-kafka-env.ts',
    'apps/server/src/email-config.ts',
    'apps/server/src/email-source.ts',
    'apps/server/src/session-options.ts',
    'apps/server/src/sign-in-protection-options.ts',
    'apps/server/src/oidc-options.ts',
    'packages/plugins/counterparty/src/geo/geo.service.ts',
    'packages/plugins/search/src/search-service.client.ts',
    'packages/plugins/search/src/search.plugin.ts',
    'packages/shared/src/api-key.ts',
];
const GEO_DYNAMIC = /^GEO_[A-Z_]+?_(URL|BROWSER_[A-Z_]+)$/;
// Read by people, docker compose itself or the test harness, so no scanned file reads them.
const MANUAL = ['COMPOSE_PROFILES', 'GITHUB_TOKEN', 'TEST_DB_PORT'];

const topicNames = new Set(ALL_INBOUND_STREAMS.map(topicEnvName));

interface Row {
    name: string;
    compose: string | null;
}

function referenceRows(): Row[] {
    let hasComposeColumn = false;
    return read(REFERENCE)
        .split('\n')
        .flatMap(line => {
            const cells = line.split('|').map(cell => cell.trim());
            if (cells[1] === 'Variable') hasComposeColumn = cells[3] === 'Production compose';
            const name = /^`([A-Z][A-Z0-9_]*)`$/.exec(cells[1] ?? '')?.[1];
            return name ? [{ name, compose: hasComposeColumn ? cells[3] : null }] : [];
        });
}

const templateNames = (path: string): string[] =>
    [...read(path).matchAll(/^(?:#\s*)?([A-Z][A-Z0-9_]*)=/gm)].map(match => match[1]);

function composeNames(): Set<string> {
    const keys = read(PRODUCTION_COMPOSE).matchAll(/^\s+([A-Z][A-Z0-9_]*):/gm);
    return new Set([...interpolated(PRODUCTION_COMPOSE), ...[...keys].map(match => match[1])]);
}

const reads = codeReads();
const rows = referenceRows();
const documented = new Set(rows.map(row => row.name));
const infra = new Set(INFRA_CONSUMERS.flatMap(path => [...interpolated(path)]));
const consumed = (name: string): boolean =>
    reads.names.has(name) ||
    infra.has(name) ||
    MANUAL.includes(name) ||
    GEO_DYNAMIC.test(name) ||
    topicNames.has(name);
const isDocumented = (name: string): boolean =>
    documented.has(name) || (name.startsWith(TOPIC_ENV_PREFIX) && topicNames.has(name));

describe('environment variable reference', () => {
    it('scans the readers it relies on', () => {
        for (const name of ['COOKIE_SECRET', 'OIDC_CLIENT_ID', 'SEARCH_SERVICE_API_KEY_PUBLIC'])
            expect(reads.names.has(name)).toBe(true);
        expect(reads.computed.filter(path => !COMPUTED_READERS.includes(path))).toEqual([]);
    });

    it('documents every variable read in production code', () => {
        const missing = [...reads.names].filter(([name]) => !isDocumented(name));
        expect(missing).toEqual([]);
    });

    it('documents each name once', () => {
        const names = rows.map(row => row.name);
        expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
    });

    it('documents and templates only consumed names', () => {
        const names = [...documented, ...TEMPLATES.flatMap(templateNames)];
        expect([...new Set(names.filter(name => !consumed(name)))]).toEqual([]);
    });

    it('documents every templated name', () => {
        const names = TEMPLATES.flatMap(templateNames);
        expect([...new Set(names.filter(name => !isDocumented(name)))]).toEqual([]);
    });

    it('lists every production compose variable in the production template', () => {
        const template = new Set(templateNames(PRODUCTION_TEMPLATE));
        expect([...interpolated(PRODUCTION_COMPOSE)].filter(name => !template.has(name))).toEqual(
            [],
        );
    });

    it('states truthfully whether the production compose file uses a name', () => {
        const used = composeNames();
        const wrong = rows.filter(
            row => row.compose !== null && row.compose !== (used.has(row.name) ? 'yes' : 'no'),
        );
        expect(wrong).toEqual([]);
    });
});
