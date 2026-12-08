import { describe, expect, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import {
    APPROVAL_READERS,
    APPROVAL_REQUESTERS,
    VISIBLE_COUNTERPARTIES,
    counterpartyErpId,
    type ActorKey,
    type ApprovalKey,
} from '../seed/fixture-plan';

const TERMS = `query($e: String!) { creditTermExtensionRequests(counterpartyErpId: $e) { id status } }`;

const KEYS = Object.keys(APPROVAL_REQUESTERS) as ApprovalKey[];

describe.each(APPROVAL_READERS)('payment term requests for %s', (key: ActorKey) => {
    it('lists the requests of exactly the visible counterparties', async () => {
        const token = await staffToken(key);
        const visible: string[] = VISIBLE_COUNTERPARTIES[key];
        for (const k of KEYS) {
            const r = await admin<{ creditTermExtensionRequests: { id: string }[] }>(token, TERMS, {
                e: counterpartyErpId(k),
            });
            expect(r.errors).toEqual([]);
            expect(r.data!.creditTermExtensionRequests.map(i => i.id)).toEqual(
                visible.includes(k) ? [seed().approvals.creditTerms[k]] : [],
            );
        }
    });
});
