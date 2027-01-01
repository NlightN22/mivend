import { describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { counterpartyErpId, type ActorKey, type CounterpartyKey } from '../seed/fixture-plan';

const QUERY = `query($id: ID!, $input: SalesDynamicsCardInput!) {
  counterpartySalesDynamics(counterpartyId: $id, input: $input) {
    state partiallyVisible currencies { currency series { key } }
  }
}`;
const LIST = `query { counterparties(options: { take: 100 }) { items { id erpId } } }`;
const INPUT = { from: '2026-01-01T00:00:00Z', to: '2026-03-01T00:00:00Z' };

interface Card {
    state: string;
    currencies: Array<{ series: Array<{ key: string }> }>;
}

async function idOf(key: CounterpartyKey): Promise<string> {
    const result = await admin<{ counterparties: { items: Array<{ id: string; erpId: string }> } }>(
        await staffToken('superadmin'),
        LIST,
    );
    return result.data!.counterparties.items.find(i => i.erpId === counterpartyErpId(key))!.id;
}

// The analytics double answers each month read with one series whose key is the request it received.
async function card(actor: ActorKey | 'superadmin', key: CounterpartyKey): Promise<Card> {
    const result = await admin<{ counterpartySalesDynamics: Card }>(
        await staffToken(actor),
        QUERY,
        { id: await idOf(key), input: INPUT },
    );
    expect(result.errors ?? []).toEqual([]);
    return result.data!.counterpartySalesDynamics;
}

describe('counterpartySalesDynamics scope', () => {
    it('asks the analytics service for the ERP id of a counterparty the viewer sees', async () => {
        const result = await card('manager-a', 'a-own');

        expect(result.state).toBe('OK');
        const asked = JSON.parse(result.currencies[0].series[0].key) as {
            counterpartyIds: string[];
            granularity: string;
        };
        expect(asked).toMatchObject({
            counterpartyIds: [counterpartyErpId('a-own')],
            granularity: 'GRANULARITY_MONTH',
        });
    });

    it('answers an empty card, not an error, for a counterparty the viewer cannot see', async () => {
        const result = await card('manager-a', 'b-own');

        expect(result).toMatchObject({ state: 'OK', currencies: [] });
    });

    it('is denied to a role without the analytics right', async () => {
        const result = await admin(await staffToken('operator-a'), QUERY, {
            id: await idOf('a-own'),
            input: INPUT,
        });

        expect(result.errors?.length ?? 0).toBeGreaterThan(0);
        expect(result.data?.counterpartySalesDynamics ?? null).toBeNull();
    });

    it('refuses a period that is not whole months', async () => {
        const result = await admin(await staffToken('superadmin'), QUERY, {
            id: await idOf('a-own'),
            input: { from: '2026-01-05T00:00:00Z', to: '2026-03-01T00:00:00Z' },
        });

        expect(result.errors?.length ?? 0).toBeGreaterThan(0);
    });
});
