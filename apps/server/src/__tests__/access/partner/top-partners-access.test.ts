import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const TOP = `query($i: TopPartnersInput!) { ownTopPartners(input: $i) { state partiallyVisible currencies { currency rows { partnerName amount } } } }`;
const FACT = `query($a: ID!, $m: String!) { salesPlanFactDaily(administratorId: $a, month: $m) { state lines { lineId } plan fact days { day } } }`;
const INPUT = { from: '2026-02-01T00:00:00Z', to: '2027-02-01T00:00:00Z' };

type Key = 'own' | 'foreign' | 'team';
const ids = {} as Record<Key, string>;
const names: Record<Key, string> = {
    own: 'Access top partner own',
    foreign: 'Access top partner foreign',
    team: 'Access top partner free',
};

interface Card {
    state: string;
    partiallyVisible: boolean;
    currencies: Array<{ rows: Array<{ partnerName: string; amount: string }> }>;
}

// The analytics double answers a set read with one row per set whose amount is the number of counterparties sent for it.
async function top(actor: ActorKey | 'superadmin'): Promise<Card> {
    const result = await admin<{ ownTopPartners: Card }>(await staffToken(actor), TOP, {
        i: INPUT,
    });
    expect(result.errors ?? []).toEqual([]);
    expect(result.data!.ownTopPartners.state, JSON.stringify(result.data)).toBe('OK');
    return result.data!.ownTopPartners;
}
const rowsOf = (card: Card): Record<string, string> =>
    Object.fromEntries(
        card.currencies
            .flatMap(c => c.rows)
            .filter(r => r.partnerName.startsWith('Access top partner'))
            .map(r => [r.partnerName, r.amount]),
    );

// Same layout as the partner visibility spec: manager-a owns a partner holding a-own and b-own (branch B, outside his sight).
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-own', 'a-free', 'b-team', 'b-own']);
    const make = async (key: Key, counterparty: string, owner: ActorKey): Promise<void> => {
        const result = await admin<{ createPartner: { id: string } }>(director, CREATE, {
            i: {
                counterpartyId: seed().counterparties[counterparty as 'a-own'],
                name: names[key],
                responsibleAdministratorId: seed().admins[owner],
            },
        });
        expect(result.errors).toEqual([]);
        ids[key] = result.data!.createPartner.id;
    };
    await make('own', 'a-own', 'manager-a');
    await make('foreign', 'b-team', 'manager-b');
    await make('team', 'a-free', 'head-a');
    const link = await admin(director, LINK, { p: ids.own, c: seed().counterparties['b-own'] });
    expect(link.errors).toEqual([]);
});

afterAll(async () => {
    const director = await staffToken('director');
    await restoreToSeedPartner(director, [ids.own, ids.foreign].filter(Boolean));
});

describe('ownTopPartners access', () => {
    it('ranks every partner with all its counterparties for the whole-company scope', async () => {
        const card = await top('director');
        expect(rowsOf(card)).toEqual({
            [names.own]: '2.00',
            [names.foreign]: '1.00',
            [names.team]: '1.00',
        });
        expect(card.partiallyVisible).toBe(false);
    });

    it('shows a manager only the partners he owns, with the counterparties the partner link opens to him', async () => {
        const card = await top('manager-a');
        expect(rowsOf(card)).toEqual({ [names.own]: '2.00' });
    });

    it('shows a head the partners of his scope and says when counterparties are out of sight', async () => {
        const card = await top('head-a');
        expect(Object.keys(rowsOf(card)).sort()).toEqual([names.own, names.team].sort());
        expect(rowsOf(card)[names.own]).toBe('1.00');
        expect(card.partiallyVisible).toBe(true);
    });

    it("never names another manager's partner", async () => {
        expect(Object.keys(rowsOf(await top('manager-b')))).not.toContain(names.own);
    });

    it('is denied to a role without the analytics right', async () => {
        const result = await admin(await staffToken('operator-a'), TOP, { i: INPUT });
        expect(JSON.stringify(result.errors)).toMatch(DENIED);
    });
});

describe('salesPlanFactDaily access', () => {
    it('is denied to a role without the plan right', async () => {
        const result = await admin(await staffToken('operator-a'), FACT, {
            a: seed().admins['operator-a'],
            m: '2027-01',
        });
        expect(JSON.stringify(result.errors)).toMatch(DENIED);
    });

    it('answers no plan and no figures to a viewer who sees no plan line', async () => {
        const result = await admin<{
            salesPlanFactDaily: {
                state: string;
                lines: unknown[];
                fact: number | null;
                days: unknown[];
            };
        }>(await staffToken('manager-a'), FACT, { a: seed().admins['manager-a'], m: '2027-01' });
        expect(result.errors ?? []).toEqual([]);
        expect(result.data!.salesPlanFactDaily).toMatchObject({
            state: 'NO_PLAN',
            lines: [],
            fact: null,
            days: [],
        });
    });
});
