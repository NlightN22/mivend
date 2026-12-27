import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { PRICE_TYPES } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const SET = `mutation($p: ID!, $t: ID, $r: String!) { setPartnerPriceType(partnerId: $p, priceTypeId: $t, reason: $r) { id priceTypeId } }`;
const TYPES = `{ priceTypes { id code } }`;

let partnerId = '';
const typeIds = {} as Record<string, string>;

// The partner price type is a mivend-only commercial setting: writers need the partner edit right, scope and an allowed selling type.
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-own']);
    const made = await admin<{ createPartner: { id: string } }>(director, CREATE, {
        i: {
            counterpartyId: seed().counterparties['a-own'],
            name: 'Access price type',
            responsibleAdministratorId: seed().admins['manager-a'],
        },
    });
    expect(made.errors).toEqual([]);
    partnerId = made.data!.createPartner.id;
    const types = await admin<{ priceTypes: { id: string; code: string }[] }>(
        await staffToken('superadmin'),
        TYPES,
    );
    for (const t of types.data!.priceTypes) typeIds[t.code] = t.id;
});

afterAll(async () => {
    await restoreToSeedPartner(await staffToken('director'), [partnerId].filter(Boolean));
});

describe('setPartnerPriceType', () => {
    it('is refused to a reader without the partner edit right', async () => {
        const result = await admin(await staffToken('manager-a'), SET, {
            p: partnerId,
            t: typeIds[PRICE_TYPES.a],
            r: 'x',
        });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('lets an editor set and clear an allowed type with a reason', async () => {
        const director = await staffToken('director');
        const set = await admin<{ setPartnerPriceType: { priceTypeId: string | null } }>(
            director,
            SET,
            { p: partnerId, t: typeIds[PRICE_TYPES.a], r: 'access test' },
        );
        expect(set.errors).toEqual([]);
        expect(set.data!.setPartnerPriceType.priceTypeId).toBe(typeIds[PRICE_TYPES.a]);
        const cleared = await admin<{ setPartnerPriceType: { priceTypeId: string | null } }>(
            director,
            SET,
            { p: partnerId, t: null, r: 'access test clear' },
        );
        expect(cleared.errors).toEqual([]);
        expect(cleared.data!.setPartnerPriceType.priceTypeId).toBeNull();
    });

    it('refuses an empty reason, a purchase type and an unknown type', async () => {
        const director = await staffToken('director');
        const empty = await admin(director, SET, {
            p: partnerId,
            t: typeIds[PRICE_TYPES.a],
            r: ' ',
        });
        expect(empty.errors).not.toEqual([]);
        for (const t of [typeIds[PRICE_TYPES.purchase], '999999']) {
            const bad = await admin(director, SET, { p: partnerId, t, r: 'x' });
            expect(bad.errors, String(t)).not.toEqual([]);
        }
    });
});
