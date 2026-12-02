import { beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staff, staffToken } from '../harness/actors';
import {
    ALLOWED_PRICE_TYPES,
    APPROVAL_PRICE_TYPE,
    APPROVAL_READERS,
    APPROVAL_REQUESTERS,
    VISIBLE_COUNTERPARTIES,
    counterpartyErpId,
    type ActorKey,
    type ApprovalKey,
} from '../seed/fixture-plan';

const ONE = `query($id: ID!) { approvalRequest(id: $id) { id } }`;
const INBOX = `{ myApprovalsInbox(awaitingOptions: { take: 100 }, allInvolvedOptions: { take: 100 }) {
    awaitingMyDecision { totalItems items { id } } allInvolved { totalItems items { id } } } }`;
const DECIDE = `mutation($id: ID!) { decideDiscountGrantRequest(requestId: $id, decision: "rejected") { id status } }`;
const STATUS = `query($id: ID!) { approvalRequest(id: $id) { status } }`;
const TERMS = `query($e: String!) { creditTermExtensionRequests(counterpartyErpId: $e) { id status } }`;

const KEYS = Object.keys(APPROVAL_REQUESTERS) as ApprovalKey[];

const grantsOf = (key: ApprovalKey): string[] => {
    const ids = seed().approvals;
    return key === 'a-own' ? [ids.grants[key], ids.probe] : [ids.grants[key]];
};
const allSeeded = (): string[] => KEYS.flatMap(grantsOf).sort();
const visibleTo = (actor: ActorKey): string[] =>
    KEYS.filter(k => ALLOWED_PRICE_TYPES[actor]?.includes(APPROVAL_PRICE_TYPE[k]) ?? true)
        .flatMap(grantsOf)
        .sort();

interface Page {
    totalItems: number;
    items: { id: string }[];
}

async function inbox(token: string): Promise<{ awaiting: Page; involved: Page }> {
    const r = await admin<{ myApprovalsInbox: { awaitingMyDecision: Page; allInvolved: Page } }>(
        token,
        INBOX,
    );
    expect(r.errors).toEqual([]);
    return {
        awaiting: r.data!.myApprovalsInbox.awaitingMyDecision,
        involved: r.data!.myApprovalsInbox.allInvolved,
    };
}

const seededIn = (page: Page): string[] => {
    const seeded = new Set(allSeeded());
    return page.items
        .map(i => i.id)
        .filter(id => seeded.has(id))
        .sort();
};

// A company-wide grant request follows no order or branch: it is gated by price type only.
describe.each(APPROVAL_READERS)('company-wide grant requests for %s', (key: ActorKey) => {
    let token: string;
    const decider = staff(key).role !== 'manager';

    beforeAll(async () => {
        token = await staffToken(key);
    });

    it('by id, each request is visible exactly when its price type is allowed', async () => {
        const expected = visibleTo(key);
        for (const id of allSeeded()) {
            const r = await admin<{ approvalRequest: { id: string } | null }>(token, ONE, { id });
            expect(r.errors).toEqual([]);
            expect(r.data!.approvalRequest !== null, `request ${id}`).toBe(expected.includes(id));
        }
    });

    it('the inbox lists the visible requests and its counts match', async () => {
        const { awaiting, involved } = await inbox(token);
        expect(awaiting.totalItems).toBe(awaiting.items.length);
        expect(involved.totalItems).toBe(involved.items.length);
        if (decider) {
            expect(seededIn(awaiting)).toEqual(visibleTo(key));
        } else {
            const own = KEYS.filter(k => APPROVAL_REQUESTERS[k] === key).flatMap(grantsOf);
            expect(own.length, 'the manager requested something').toBeGreaterThan(0);
            expect(seededIn(involved)).toEqual(own.sort());
        }
    });

    if (staff(key).scope === 'all')
        it("sees exactly the superadmin's seeded requests", async () => {
            const all = await inbox(await staffToken('superadmin'));
            expect(seededIn(all.awaiting)).toEqual(allSeeded());
            expect(seededIn((await inbox(token)).awaiting)).toEqual(seededIn(all.awaiting));
        });
});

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

describe('deciding a grant request follows the permission', () => {
    const status = async (id: string): Promise<string> => {
        const r = await admin<{ approvalRequest: { status: string } }>(
            await staffToken('superadmin'),
            STATUS,
            { id },
        );
        expect(r.errors).toEqual([]);
        return r.data!.approvalRequest.status;
    };

    it('a manager cannot decide a request, which stays pending', async () => {
        const { probe } = seed().approvals;
        const r = await admin(await staffToken('manager-a'), DECIDE, { id: probe });
        expect(r.errors.join(' '), probe).toMatch(DENIED);
        expect(await status(probe)).toBe('pending');
    });

    it('a department head decides it', async () => {
        const { probe } = seed().approvals;
        const r = await admin(await staffToken('head-a'), DECIDE, { id: probe });
        expect(r.errors).toEqual([]);
        expect(await status(probe)).toBe('rejected');
    });
});
