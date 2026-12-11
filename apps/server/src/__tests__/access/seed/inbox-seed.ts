import type { SyntheticMessage } from '@mivend/plugin-erp-integration';

import { deliverMessages, runSqlOn } from '../../seed-delivery/inbox-delivery';
import { testDbConnection } from '../harness/test-database';

// The access seeds write into their throwaway database; see seed-delivery/inbox-delivery.ts.
export function deliverToInbox(
    database: string,
    messages: SyntheticMessage[],
    allowNoop = false,
): Promise<void> {
    return deliverMessages({ ...testDbConnection(), database }, messages, allowNoop);
}

export function runSql(database: string, sql: string, params: unknown[] = []): Promise<number> {
    return runSqlOn({ ...testDbConnection(), database }, sql, params);
}
