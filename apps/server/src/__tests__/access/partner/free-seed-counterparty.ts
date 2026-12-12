import { expect } from 'vitest';

import { admin, seed } from '../harness/actors';
import { counterpartyName, type CounterpartyKey } from '../seed/fixture-plan';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';

const FIND = `query($n: String!) { partners(options: { take: 2, filter: { name: { eq: $n } } }) { items { id } } }`;
const HOLDERS = `query($n: String!) { partners(options: { take: 20, filter: { counterpartyName: { contains: $n } } }) { items { id } } }`;
const UNLINK = `mutation($p: ID!, $c: ID!) { unlinkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const MERGE = `mutation($s: ID!, $t: ID!, $r: String!) { mergePartners(sourcePartnerId: $s, targetPartnerId: $t, reason: $r) { id } }`;

export async function seedPartnerId(token: string): Promise<string> {
    const found = await admin<{ partners: { items: { id: string }[] } }>(token, FIND, {
        n: SEED_PARTNER_NAME,
    });
    expect(found.errors).toEqual([]);
    return found.data!.partners.items[0]!.id;
}

// The last member of a partner cannot be unlinked, so a counterparty goes home by merging its partner back.
export async function restoreToSeedPartner(token: string, partnerIds: string[]): Promise<string[]> {
    const home = await seedPartnerId(token);
    const errors: string[] = [];
    for (const id of partnerIds.filter(p => p !== home)) {
        const merged = await admin(token, MERGE, {
            s: id,
            t: home,
            r: 'access test: restore the seed partner',
        });
        errors.push(...merged.errors);
    }
    return errors;
}

// A test that makes its own partner for a seed counterparty frees it first, wherever an earlier spec left it.
export async function freeFromSeedPartner(token: string, keys: CounterpartyKey[]): Promise<void> {
    const home = await seedPartnerId(token);
    for (const key of keys) {
        const holders = await admin<{ partners: { items: { id: string }[] } }>(token, HOLDERS, {
            n: counterpartyName(key),
        });
        expect(holders.errors).toEqual([]);
        const foreign = holders.data!.partners.items.map(i => i.id).filter(id => id !== home);
        expect(await restoreToSeedPartner(token, foreign)).toEqual([]);
        const result = await admin(token, UNLINK, { p: home, c: seed().counterparties[key] });
        if (!result.errors.join().includes('does not belong to this partner'))
            expect(result.errors).toEqual([]);
    }
}

const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;

// Gives the counterparties back to the seed partner wherever a spec left them: merged home, moved home, or linked again when unlinked.
export async function returnToSeedPartner(
    token: string,
    partnerIds: string[],
    keys: CounterpartyKey[],
): Promise<void> {
    expect(await restoreToSeedPartner(token, partnerIds)).toEqual([]);
    const home = await seedPartnerId(token);
    const holders = async (key: CounterpartyKey): Promise<string[]> => {
        const found = await admin<{ partners: { items: { id: string }[] } }>(token, HOLDERS, {
            n: counterpartyName(key),
        });
        expect(found.errors).toEqual([]);
        return found.data!.partners.items.map(i => i.id);
    };
    for (const key of keys) {
        expect(await restoreToSeedPartner(token, await holders(key))).toEqual([]);
        if ((await holders(key)).includes(home)) continue;
        const linked = await admin(token, LINK, { p: home, c: seed().counterparties[key] });
        expect(linked.errors).toEqual([]);
    }
}
