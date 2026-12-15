import { describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import type { ActorKey, CounterpartyKey } from '../seed/fixture-plan';

const START = `mutation($c: ID!, $p: ID) { startActingSession(counterpartyId: $c, tradingPointId: $p) { ticket } }`;

async function start(
    actor: ActorKey,
    counterparty: CounterpartyKey,
    point?: CounterpartyKey,
): Promise<{ ticket: string | undefined; errors: string }> {
    const r = await admin<{ startActingSession: { ticket: string } }>(
        await staffToken(actor),
        START,
        { c: seed().counterparties[counterparty], p: point ? seed().points[point] : null },
    );
    return { ticket: r.data?.startActingSession.ticket, errors: r.errors.join() };
}

describe('startActingSession scope', () => {
    it('lets a manager start for their own client and its point', async () => {
        const own = await start('manager-a', 'a-own', 'a-own');
        expect(own.errors).toBe('');
        expect(own.ticket).toBeTruthy();
    });

    it.each([
        ['manager-a', 'b-own'],
        ['manager-b', 'a-own'],
        ['manager-a', 'b-team'],
    ] as const)('refuses %s the client %s they may not write', async (actor, counterparty) => {
        const refused = await start(actor, counterparty);
        expect(refused.errors).toMatch(DENIED);
        expect(refused.ticket).toBeUndefined();
    });

    it("refuses another client's trading point", async () => {
        const refused = await start('manager-a', 'a-own', 'b-own');
        expect(refused.errors).toContain('ORDER_NOT_READY: trading-point-invalid');
        expect(refused.ticket).toBeUndefined();
    });
});
