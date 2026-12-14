import type { RequestContext } from '@vendure/core';

import type { DocumentScopePort } from './document-scope.port';
import { type LookupMemo, memoized } from './lookup-memo';

// One batched question for the requests not yet answered in this memo, so lines never ask again.
export async function outsideScope(
    port: DocumentScopePort,
    ctx: RequestContext,
    requestUuids: string[],
    counterpartyId: string | null,
    memo?: LookupMemo,
): Promise<Set<string>> {
    if (!port.active || requestUuids.length === 0) return new Set();
    const unique = [...new Set(requestUuids)];
    const key = (uuid: string): string => `scope:${counterpartyId ?? ''}:${uuid}`;
    const missing = unique.filter(uuid => !memo?.has(key(uuid)));
    const batch = port.outside(ctx, missing, counterpartyId);
    const answers = await Promise.all(
        unique.map(uuid => memoized(memo, key(uuid), async () => (await batch).has(uuid))),
    );
    return new Set(unique.filter((_uuid, i) => answers[i]));
}
