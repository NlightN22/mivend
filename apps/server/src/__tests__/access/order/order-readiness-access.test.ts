import { describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import type { ActorKey, CounterpartyKey } from '../seed/fixture-plan';

const READINESS = `query($c: ID!, $p: ID) { orderReadiness(counterpartyId: $c, tradingPointId: $p) {
    ready items { code severity subject } } }`;

interface Readiness {
    ready: boolean;
    items: Array<{ code: string; severity: string }>;
}

async function read(
    actor: ActorKey,
    counterparty: CounterpartyKey,
): Promise<{ data: Readiness | undefined; errors: string }> {
    const r = await admin<{ orderReadiness: Readiness }>(await staffToken(actor), READINESS, {
        c: seed().counterparties[counterparty],
        p: null,
    });
    return { data: r.data?.orderReadiness, errors: r.errors.join() };
}

describe('orderReadiness scope', () => {
    it('answers a manager for their own client with a boolean and coded items', async () => {
        const own = await read('manager-a', 'a-own');
        expect(own.errors).toBe('');
        expect(typeof own.data?.ready).toBe('boolean');
        expect(Array.isArray(own.data?.items)).toBe(true);
    });

    it.each([
        ['manager-a', 'b-own'],
        ['manager-b', 'a-own'],
        ['manager-a', 'b-team'],
    ] as const)('refuses %s the client %s they may not write', async (actor, counterparty) => {
        const refused = await read(actor, counterparty);
        expect(refused.errors).toMatch(DENIED);
        expect(refused.data).toBeUndefined();
    });
});
