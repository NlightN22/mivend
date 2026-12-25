import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

export const REPO_ROOT = resolve(__dirname, '../../../../..');
export const STACK_DIR = resolve(REPO_ROOT, 'apps/server/.e2e-stack');
export const E2E_PREFIX = 'mivend_e2e_';
export const E2E_LOCK_FILE = '/tmp/mivend-e2e.lock';
// A parallel night shard runs on its own ports, auth directory and state files, shifted by E2E_PORT_OFFSET.
export const E2E_PORT_OFFSET = Number(process.env.E2E_PORT_OFFSET ?? 0);
export const E2E_SLOT = E2E_PORT_OFFSET === 0 ? '' : `-p${E2E_PORT_OFFSET}`;
// Playwright's storage states: tokens for this run's database, useless once it is dropped.
export const E2E_AUTH_DIR_NAME = `.auth${E2E_SLOT}`;
export const E2E_AUTH_DIR = resolve(REPO_ROOT, 'packages/e2e', E2E_AUTH_DIR_NAME);
// Clear of make dev (3000, 5173/5174) and staging-integration (3010, 5183-5185).
export const E2E_PORTS = {
    server: 3020 + E2E_PORT_OFFSET,
    storefront: 5193 + E2E_PORT_OFFSET,
    manager: 5194 + E2E_PORT_OFFSET,
    oidc: 3995 + E2E_PORT_OFFSET,
};

function parseEnvFile(path: string): Record<string, string> {
    const env: Record<string, string> = {};
    for (const line of readFileSync(path, 'utf8').split('\n')) {
        const match = /^\s*([A-Z0-9_]+)=(.*)$/.exec(line);
        if (match) env[match[1]] = match[2].trim();
    }
    return env;
}

// The local contour's settings, so the e2e server behaves like make dev on its own database.
export function localContourEnv(): Record<string, string> {
    const own = resolve(REPO_ROOT, 'apps/server/.env.central');
    return parseEnvFile(existsSync(own) ? own : `${own}.example`);
}

export function serverEnv(
    base: Record<string, string>,
    name: string,
    rabbitUrl: string,
    analytics?: { address: string; keyFile: string },
): Record<string, string> {
    return {
        ...base,
        PORT: String(E2E_PORTS.server),
        MANAGER_PUBLIC_URL: `http://localhost:${E2E_PORTS.manager}`,
        EXTERNAL_APPROVALS_LINK_BASE_URL: `https://localhost:${E2E_PORTS.manager}`,
        STOREFRONT_PUBLIC_URL: `http://localhost:${E2E_PORTS.storefront}`,
        OIDC_ISSUER_URL: `http://localhost:${E2E_PORTS.oidc}/realms/staff`,
        OIDC_CLIENT_ID: 'mivend-local',
        OIDC_CLIENT_SECRET: 'mivend-local-secret',
        OIDC_REDIRECT_URI: `http://localhost:${E2E_PORTS.manager}/oidc/callback`,
        EMAIL_DEV_MAILBOX_ENABLED: 'true',
        // The specs place orders and wait for the ranking; the default hour would freeze the first read.
        POPULAR_RANKING_TTL_MS: '1000',
        SESSION_MAX_ACTIVE_CUSTOMER: '20',
        SESSION_MAX_ACTIVE_STAFF: '20',
        SIGN_IN_THROTTLE_ENABLED: 'false',
        DB_NAME: name,
        RABBITMQ_URL: rabbitUrl,
        ELASTICSEARCH_INDEX_PREFIX: `${name}-`,
        // The analytics service is a test double that echoes what the server asked for.
        ...(analytics
            ? {
                  ANALYTICS_GRPC_ADDRESS: analytics.address,
                  ANALYTICS_GRPC_KEY_FILE: analytics.keyFile,
                  ANALYTICS_GRPC_INSECURE: 'true',
              }
            : {}),
    };
}

export function testRunEnv(base: Record<string, string>, name: string): Record<string, string> {
    return {
        SERVER_URL: `http://localhost:${E2E_PORTS.server}`,
        STOREFRONT_URL: `http://localhost:${E2E_PORTS.storefront}`,
        MANAGER_URL: `http://localhost:${E2E_PORTS.manager}`,
        ERP_CALLBACK_API_KEY: base.ERP_CALLBACK_API_KEY,
        SUPERADMIN_USERNAME: base.SUPERADMIN_USERNAME,
        SUPERADMIN_PASSWORD: base.SUPERADMIN_PASSWORD,
        E2E_DB_NAME: name,
        MOCK_OIDC_URL: `http://localhost:${E2E_PORTS.oidc}`,
        E2E_AUTH_DIR_NAME,
    };
}
