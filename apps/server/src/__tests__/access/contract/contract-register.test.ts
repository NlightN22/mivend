import { beforeAll, describe, expect, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const REGISTER = `query($o: RegisterContractListOptions) { contractsRegister(options: $o) { totalItems items { id counterpartyId scanPresent } } }`;

const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
};

const input = (counterpartyId: string, name: string): Record<string, unknown> => ({
    counterpartyId,
    name,
    organizationId: 'access-org',
    priceTypeId: PRICE_TYPES.a,
    currency: 'RUB',
    contractDate: day(-100),
    validFrom: day(-100),
    validTo: day(200),
    paymentKind: 'bank',
    contractType: 'type-access',
    contractKind: 'kind-access',
    settlementMode: 'by-orders',
});

type Page = { contractsRegister: { totalItems: number; items: Array<{ id: string }> } };

describe('contracts register', () => {
    const ids = { own: '', other: '' };

    async function make(counterparty: string, name: string): Promise<string> {
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            { i: input(counterparty, name) },
        );
        expect(made.errors).toEqual([]);
        return made.data!.createContract.id;
    }

    beforeAll(async () => {
        ids.own = await make(seed().counterparties['a-own'], 'register-own');
        ids.other = await make(seed().counterparties['b-own'], 'register-other');
    });

    it.each(['head-a', 'manager-a'] as ActorKey[])(
        'shows %s only the contracts of the counterparties in scope, and the total matches',
        async key => {
            const page = await admin<Page>(await staffToken(key), REGISTER, { o: { take: 100 } });
            expect(page.errors).toEqual([]);
            const listed = page.data!.contractsRegister.items.map(i => i.id);
            expect(listed).not.toContain(ids.other);
            expect(page.data!.contractsRegister.totalItems).toBe(listed.length);
            if (key === 'head-a') expect(listed).toContain(ids.own);
        },
    );

    it('shows the operator the contracts of a granted manager, as the counterparty list does', async () => {
        const page = await admin<Page>(await staffToken('operator-a'), REGISTER, {
            o: { take: 100 },
        });
        const listed = page.data!.contractsRegister.items.map(i => i.id);
        expect(listed).toEqual(expect.arrayContaining([ids.own, ids.other]));
    });

    it('shows the general director every contract, and a filter narrows it inside the scope', async () => {
        const token = await staffToken('director');
        const all = await admin<Page>(token, REGISTER, { o: { take: 100 } });
        const listed = all.data!.contractsRegister.items.map(i => i.id);
        expect(listed).toEqual(expect.arrayContaining([ids.own, ids.other]));
        const named = await admin<Page>(token, REGISTER, {
            o: { filter: { name: { eq: 'register-other' } } },
        });
        expect(named.data!.contractsRegister.items.map(i => i.id)).toEqual([ids.other]);
    });
});
