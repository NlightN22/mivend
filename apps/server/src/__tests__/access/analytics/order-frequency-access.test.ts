import { describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { counterpartyErpId, counterpartyName, type ActorKey } from '../seed/fixture-plan';

const QUERY = `query($input: OrderFrequencyInput!) {
  ownOrderFrequency(input: $input) { state cut customers { counterpartyId name orderCount } }
}`;
const LIST = `query { counterparties(options: { take: 100 }) { items { id shortName legalName } } }`;

interface Customer {
    counterpartyId: string | null;
    name: string | null;
}

async function frequency(
    actor: ActorKey | 'superadmin',
    timeZone?: string,
): Promise<{ state: string; customers: Customer[] }> {
    const result = await admin<{
        ownOrderFrequency: { state: string; customers: Customer[] };
    }>(await staffToken(actor), QUERY, {
        input: {
            from: '2026-01-01T00:00:00Z',
            to: '2026-02-01T00:00:00Z',
            limit: 100,
            ...(timeZone ? { timeZone } : {}),
        },
    });
    expect(result.errors ?? []).toEqual([]);
    return result.data!.ownOrderFrequency;
}

async function visibleIds(actor: ActorKey): Promise<string[]> {
    const result = await admin<{ counterparties: { items: Array<{ id: string }> } }>(
        await staffToken(actor),
        LIST,
    );
    return result.data!.counterparties.items.map(i => String(i.id)).sort();
}

const namedIds = (customers: Customer[]): string[] =>
    customers
        .filter(c => c.counterpartyId !== null)
        .map(c => c.counterpartyId as string)
        .sort();

describe('ownOrderFrequency scope', () => {
    it.each<ActorKey>(['manager-a', 'manager-b', 'head-a', 'head-b'])(
        '%s gets rows only for the customers they can see',
        async actor => {
            const { state, customers } = await frequency(actor);

            expect(state).toBe('OK');
            expect(namedIds(customers)).toEqual(await visibleIds(actor));
            expect(customers.every(c => c.counterpartyId !== null)).toBe(true);
        },
    );

    it('keeps a customer of another manager out of the answer', async () => {
        const { customers } = await frequency('manager-a');
        const names = customers.map(c => c.name);

        expect(names).toContain(counterpartyName('a-own'));
        expect(names).not.toContain(counterpartyName('b-own'));
    });

    it('gives a scoped manager and an unrestricted role different customer sets', async () => {
        const scoped = await frequency('manager-a');
        const other = await frequency('manager-b');

        expect(namedIds(scoped.customers)).not.toEqual(namedIds(other.customers));
        for (const actor of ['director', 'superadmin'] as const) {
            const { state, customers } = await frequency(actor);
            expect(state).toBe('OK');
            expect(customers).toHaveLength(1);
            expect(customers[0].counterpartyId).toBeNull();
        }
    });

    it('never names a counterparty the viewer cannot see, even when the service returns it', async () => {
        const { customers } = await frequency('manager-a', `foreign:${counterpartyErpId('b-own')}`);

        expect(customers.map(c => c.name)).not.toContain(counterpartyName('b-own'));
        expect(namedIds(customers)).toEqual(await visibleIds('manager-a'));
        expect(customers.filter(c => c.counterpartyId === null)).toHaveLength(1);
    });

    it('is denied to a role without the analytics right', async () => {
        const result = await admin(await staffToken('operator-a'), QUERY, {
            input: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' },
        });

        expect(result.errors?.length ?? 0).toBeGreaterThan(0);
        expect(result.data?.ownOrderFrequency ?? null).toBeNull();
    });
});
