import { expect } from 'vitest';

import { admin, seed } from '../harness/actors';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';
import type { CounterpartyKey } from '../seed/fixture-plan';

const FIND = `query($n: String!) { partners(options: { take: 2, filter: { name: { eq: $n } } }) { items { id } } }`;
const UNLINK = `mutation($p: ID!, $c: ID!) { unlinkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;

// Counterparties with a portal login start in the seed partner; a test that makes its own partner frees them first.
export async function freeFromSeedPartner(token: string, keys: CounterpartyKey[]): Promise<void> {
    const found = await admin<{ partners: { items: { id: string }[] } }>(token, FIND, {
        n: SEED_PARTNER_NAME,
    });
    expect(found.errors).toEqual([]);
    const partnerId = found.data!.partners.items[0]!.id;
    for (const key of keys) {
        const result = await admin(token, UNLINK, { p: partnerId, c: seed().counterparties[key] });
        expect(result.errors).toEqual([]);
    }
}
