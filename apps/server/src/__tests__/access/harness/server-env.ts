import { randomBytes } from 'crypto';

import { SUPERADMIN } from '../seed/run-seed';
import type { TestDbConnection } from './test-database';

export interface AccessServerEnvParams {
    name: string;
    importToken: string;
    db: TestDbConnection;
    rabbitUrl: string;
    objectStoreEnv: Record<string, string>;
    analyticsAddress: string;
    analyticsKeyFile: string;
    workUrl: string;
    workKey: string;
}

export function accessServerEnv(p: AccessServerEnvParams): Record<string, string> {
    return {
        NODE_ENV: 'test',
        ONLINE_PAYMENT_STUB_ENABLED: 'true',
        VENDURE_DISABLE_TELEMETRY: 'true',
        INSTANCE_TYPE: 'central',
        INSTANCE_ID: 'access-test',
        INSTANCE_NUMBER_CODE: '900',
        BOOTSTRAP_BRANCH_NAMES: 'Default',
        DB_HOST: p.db.host,
        DB_PORT: String(p.db.port),
        DB_USERNAME: p.db.user,
        DB_PASSWORD: p.db.password,
        DB_NAME: p.name,
        RABBITMQ_URL: p.rabbitUrl,
        SUPERADMIN_USERNAME: SUPERADMIN.username,
        SUPERADMIN_PASSWORD: SUPERADMIN.password,
        COOKIE_SECRET: randomBytes(16).toString('hex'),
        ERP_IMPORT_ENABLED: 'true',
        ERP_IMPORT_TOKEN: p.importToken,
        INTEGRATION_KAFKA_ENABLED: 'false',
        ERP_CALLBACK_ENABLED: 'false',
        EMAIL_DEV_MAILBOX_ENABLED: 'false',
        API_DOCS_ENABLED: 'false',
        // The external backend connects lazily, so search needs no running service here.
        SEARCH_BACKEND: 'external',
        SEARCH_SERVICE_URL: 'http://127.0.0.1:9',
        SEARCH_SERVICE_API_KEY_PUBLIC: 'access-test',
        SEARCH_SERVICE_API_KEY_STOREFRONT: 'access-test',
        SEARCH_SERVICE_API_KEY_MANAGER: 'access-test',
        ...p.objectStoreEnv,
        // Only builds the acting hand-off link; no storefront is contacted.
        STOREFRONT_PUBLIC_URL: 'http://127.0.0.1:9',
        LEGAL_OPERATOR_NAME: 'Access Operator',
        LEGAL_CONTACT_EMAIL: 'legal@access.test',
        GEO_PROVIDERS: 'open',
        // The analytics service is a test double that echoes what the server asked for.
        ANALYTICS_GRPC_ADDRESS: p.analyticsAddress,
        ANALYTICS_GRPC_KEY_FILE: p.analyticsKeyFile,
        ANALYTICS_GRPC_INSECURE: 'true',
        EXTERNAL_APPROVALS_BASE_URL: p.workUrl,
        EXTERNAL_APPROVALS_API_KEY: p.workKey,
    };
}
