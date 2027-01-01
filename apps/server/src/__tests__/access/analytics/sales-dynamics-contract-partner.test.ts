import { describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { counterpartyErpId, saleContractName, type ActorKey } from '../seed/fixture-plan';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';

const CARD = `state partiallyVisible currencies { currency series { key } }`;
const CONTRACT = `query($id: ID!, $input: SalesDynamicsCardInput!) { contractSalesDynamics(contractId: $id, input: $input) { ${CARD} } }`;
const PARTNER = `query($id: ID!, $input: SalesDynamicsCardInput!) { partnerSalesDynamics(partnerId: $id, input: $input) { ${CARD} } }`;
const CONTRACTS = `query($c: ID!) { counterpartyContracts(counterpartyId: $c) { items { id name } } }`;
const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;
const INPUT = { from: '2026-01-01T00:00:00Z', to: '2026-03-01T00:00:00Z' };

interface Card {
    state: string;
    partiallyVisible: boolean;
    currencies: Array<{ series: Array<{ key: string }> }>;
}

// The analytics double answers each month read with one series whose key is the request it received.
const asked = (card: Card): { counterpartyIds: string[]; contractIds?: string[] } =>
    JSON.parse(card.currencies[0].series[0].key);

async function contractId(key: 'a-own' | 'b-own'): Promise<string> {
    const result = await admin<{
        counterpartyContracts: { items: Array<{ id: string; name: string }> };
    }>(await staffToken('superadmin'), CONTRACTS, { c: seed().counterparties[key] });
    return result.data!.counterpartyContracts.items.find(c => c.name === saleContractName(key))!.id;
}

async function contractCard(actor: ActorKey | 'superadmin', id: string) {
    return admin<{ contractSalesDynamics: Card }>(await staffToken(actor), CONTRACT, {
        id,
        input: INPUT,
    });
}

async function partnerCard(actor: ActorKey | 'superadmin') {
    const found = await admin<{ partners: { items: Array<{ id: string }> } }>(
        await staffToken('superadmin'),
        FIND,
        { n: SEED_PARTNER_NAME },
    );
    return admin<{ partnerSalesDynamics: Card }>(await staffToken(actor), PARTNER, {
        id: found.data!.partners.items[0].id,
        input: INPUT,
    });
}

describe('contractSalesDynamics scope', () => {
    it('asks for the contract of a counterparty the viewer sees, with that counterparty only', async () => {
        const result = await contractCard('manager-a', await contractId('a-own'));

        expect(result.errors ?? []).toEqual([]);
        const card = result.data!.contractSalesDynamics;
        expect(card.state).toBe('OK');
        expect(asked(card).counterpartyIds).toEqual([counterpartyErpId('a-own')]);
        expect(asked(card).contractIds).toHaveLength(1);
    });

    it('answers an empty card, not an error, for a contract of a counterparty the viewer cannot see', async () => {
        const result = await contractCard('manager-a', await contractId('b-own'));

        expect(result.errors ?? []).toEqual([]);
        expect(result.data!.contractSalesDynamics).toMatchObject({ state: 'OK', currencies: [] });
    });

    it('is denied to a role without the analytics right', async () => {
        const result = await contractCard('operator-a', await contractId('a-own'));

        expect(result.errors?.[0]).toMatch(DENIED);
    });
});

describe('partnerSalesDynamics scope', () => {
    it('reads only the visible counterparties of the partner and says the card is partial', async () => {
        const result = await partnerCard('manager-a');

        expect(result.errors ?? []).toEqual([]);
        const card = result.data!.partnerSalesDynamics;
        expect(asked(card).counterpartyIds).toContain(counterpartyErpId('a-own'));
        expect(asked(card).counterpartyIds).not.toContain(counterpartyErpId('b-own'));
        expect(card.partiallyVisible).toBe(true);
    });

    it('reads every open counterparty of the partner for a viewer who sees them all', async () => {
        const result = await partnerCard('superadmin');

        expect(result.errors ?? []).toEqual([]);
        const card = result.data!.partnerSalesDynamics;
        expect(asked(card).counterpartyIds).toEqual(
            expect.arrayContaining([counterpartyErpId('a-own'), counterpartyErpId('b-own')]),
        );
        expect(card.partiallyVisible).toBe(false);
    });

    it('is denied to a role without the analytics right', async () => {
        const result = await partnerCard('operator-a');

        expect(result.errors?.[0]).toMatch(DENIED);
    });
});
