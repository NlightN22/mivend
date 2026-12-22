import { beforeAll, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { GRANTS, PRICE_TYPES, grantJustification, type GrantKey } from '../seed/fixture-plan';

const REQUEST = `mutation($i: DiscountGrantInput!) { requestDiscountGrant(input: $i) { id status } }`;
const REGISTRY = `{ discountRegistryPage(options: { take: 100 }) { totalItems items { priceTypeCode justification } } }`;
const KEYS = Object.keys(GRANTS) as GrantKey[];
const HIDDEN_KEYS: GrantKey[] = ['hidden', 'confidential'];

type Registry = {
    discountRegistryPage: {
        totalItems: number;
        items: { priceTypeCode: string; justification: string }[];
    };
};

let manager: string;
let superadmin: string;

async function registry(token: string): Promise<Registry['discountRegistryPage']> {
    const result = await admin<Registry>(token, REGISTRY);
    expect(result.errors).toEqual([]);
    return result.data!.discountRegistryPage;
}

beforeAll(async () => {
    manager = await staffToken('manager-a');
    superadmin = await staffToken('superadmin');
    const all = await registry(superadmin);
    for (const key of KEYS)
        expect(
            all.items.some(i => i.justification === grantJustification(key)),
            `the ${key} grant is in the registry`,
        ).toBe(true);
});

it('the manager cannot request a grant for a hidden or confidential type, and nothing is created', async () => {
    const before = (await registry(superadmin)).totalItems;
    const day = 24 * 3600 * 1000;
    for (const code of [PRICE_TYPES.b, PRICE_TYPES.purchase]) {
        const result = await admin(manager, REQUEST, {
            i: {
                priceTypeCode: code,
                percent: 1,
                validFrom: new Date().toISOString(),
                validTo: new Date(Date.now() + 30 * day).toISOString(),
                justification: 'access-grant-denied',
            },
        });
        expect(result.errors.join(), `request for ${code}`).toMatch(DENIED);
        expect(result.data).toBeNull();
    }
    expect((await registry(superadmin)).totalItems, 'no request was created').toBe(before);
});

it("naming a visible customer does not open a type that is not that customer's own contract type", async () => {
    const before = (await registry(superadmin)).totalItems;
    const day = 24 * 3600 * 1000;
    for (const code of [PRICE_TYPES.b, PRICE_TYPES.purchase]) {
        const result = await admin(manager, REQUEST, {
            i: {
                priceTypeCode: code,
                counterpartyIds: [seed().counterparties['a-own']],
                percent: 1,
                validFrom: new Date().toISOString(),
                validTo: new Date(Date.now() + 30 * day).toISOString(),
                justification: 'access-grant-denied-named',
            },
        });
        expect(result.errors.join(), `request for ${code}`).toMatch(DENIED);
    }
    expect((await registry(superadmin)).totalItems, 'no request was created').toBe(before);
});

it('grants of hidden types exist for the superadmin but are invisible to the manager', async () => {
    const items = (await registry(manager)).items;
    const texts = items.map(i => i.justification);
    expect(texts).toContain(grantJustification('allowed'));
    for (const key of HIDDEN_KEYS) expect(texts, key).not.toContain(grantJustification(key));
    for (const key of HIDDEN_KEYS)
        expect(items.map(i => i.priceTypeCode)).not.toContain(GRANTS[key].code);
});
