import { beforeAll, describe, expect, it } from 'vitest';

import { admin, customerToken, seed, shop, staffToken } from '../harness/actors';
import { freeFromSeedPartner } from '../partner/free-seed-counterparty';
import { CUSTOMERS, type CounterpartyKey } from '../seed/fixture-plan';
import { SHOP_WRITES, pointOf, pointRow } from './trading-point-queries';

const MY_SITES = `query { myDeliverySites { own counterpartyName point { id } } }`;
const STAFF_SITES = `query($c: ID!) { deliverySites(counterpartyId: $c) { own point { id } } }`;
const PREFER = `mutation($id: ID!) { setPreferredTradingPoint(tradingPointId: $id) }`;
const PREFERRED = `query($id: ID!) { customer(id: $id) { preferredTradingPoint { id } } }`;
const EXCEPT_PREFER = SHOP_WRITES.filter(w => !w.includes('setPreferredTradingPoint'));

// a-own and b-own belong to the seed partner; a-free is freed from it first, wherever an earlier spec merged it.
const MINE: CounterpartyKey = 'a-own';
const SIBLING: CounterpartyKey = 'b-own';
const OUTSIDE: CounterpartyKey = 'a-free';
const customerA = CUSTOMERS.find(c => c.counterparty === MINE)!.key;

type Sites = { own: boolean; point: { id: string } }[];

describe('sites of the partner (#519)', () => {
    beforeAll(async () => {
        await freeFromSeedPartner(await staffToken('director'), [OUTSIDE]);
    });

    it('gives a guest no site and a customer its own site first, then the sites of its partner only', async () => {
        const guest = await shop<{ myDeliverySites: Sites }>('', MY_SITES);
        expect(guest.data?.myDeliverySites ?? []).toEqual([]);
        const result = await shop<{ myDeliverySites: Sites }>(
            await customerToken(customerA),
            MY_SITES,
        );
        expect(result.errors).toEqual([]);
        const sites = result.data!.myDeliverySites;
        expect(sites[0]).toMatchObject({ own: true, point: { id: pointOf(MINE) } });
        const ids = sites.map(s => s.point.id);
        expect(ids).toContain(pointOf(SIBLING));
        expect(ids).not.toContain(pointOf(OUTSIDE));
        expect(sites.find(s => s.point.id === pointOf(SIBLING))!.own).toBe(false);
    });

    it('shows staff a sibling site only when the sibling counterparty is visible to them', async () => {
        const director = await admin<{ deliverySites: Sites }>(
            await staffToken('director'),
            STAFF_SITES,
            { c: seed().counterparties[MINE] },
        );
        expect(director.errors).toEqual([]);
        expect(director.data!.deliverySites.map(s => s.point.id)).toContain(pointOf(SIBLING));
        // manager-a sees a-own but not b-own: the sibling's site stays out of the list
        const manager = await admin<{ deliverySites: Sites }>(
            await staffToken('manager-a'),
            STAFF_SITES,
            { c: seed().counterparties[MINE] },
        );
        expect(manager.errors).toEqual([]);
        const ids = manager.data!.deliverySites.map(s => s.point.id);
        expect(ids).toContain(pointOf(MINE));
        expect(ids).not.toContain(pointOf(SIBLING));
        const outside = await admin<{ deliverySites: Sites }>(
            await staffToken('manager-b'),
            STAFF_SITES,
            { c: seed().counterparties[MINE] },
        );
        expect(outside.data?.deliverySites ?? []).toEqual([]);
    });

    it('lets a customer prefer a site of its partner, and only that; the point stays editable by its owner alone', async () => {
        const token = await customerToken(customerA);
        const customerId = seed().customers[customerA];
        const root = await staffToken('superadmin');
        const preferred = async (): Promise<string | null> =>
            (
                await admin<{ customer: { preferredTradingPoint: { id: string } | null } }>(
                    root,
                    PREFERRED,
                    { id: customerId },
                )
            ).data!.customer.preferredTradingPoint?.id ?? null;
        const original = await preferred();
        const sibling = pointOf(SIBLING);
        const before = await pointRow(sibling);
        try {
            const allowed = await shop<{ setPreferredTradingPoint: boolean }>(token, PREFER, {
                id: sibling,
            });
            expect(allowed.errors).toEqual([]);
            expect(await preferred()).toBe(sibling);
            for (const write of EXCEPT_PREFER) {
                const result = await shop<Record<string, unknown>>(token, write, { id: sibling });
                const value = result.data ? Object.values(result.data)[0] : null;
                expect(
                    result.errors.length > 0 || value === null || value === false,
                    `refused: ${write.slice(11, 50)}`,
                ).toBe(true);
            }
            expect(await pointRow(sibling), 'the sibling point is unchanged').toEqual(before);
            const outside = await shop(token, PREFER, { id: pointOf(OUTSIDE) });
            expect(outside.errors.length).toBeGreaterThan(0);
            expect(await preferred()).toBe(sibling);
        } finally {
            await shop(token, PREFER, { id: original ?? pointOf(MINE) });
        }
    });
});
