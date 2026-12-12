import { describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';

const SITES = `query($p: ID!) { partnerSites(partnerId: $p) { totalItems items { siteId } } }`;
const DEFECTS = `{ siteDefects(take: 200) { totalItems items { siteId defects groupName } } }`;
const DEFECTS_IN_GROUP = `query($f: SiteFilterParameter) { siteDefects(filter: $f, take: 200) { totalItems items { siteId } } }`;
const REGISTRY = `{ siteList(options: { take: 200 }) { totalItems items { siteId partners { id } } } }`;
const LINK = `mutation($p: ID!, $s: ID!) { linkPartnerSite(partnerId: $p, siteId: $s) { totalItems } }`;
const UNLINK = `mutation($p: ID!, $s: ID!) { unlinkPartnerSite(partnerId: $p, siteId: $s) { totalItems } }`;

const UNKNOWN_PARTNER = '2000000000';

// Read-only: no partner is created, every seed counterparty already belongs to another partner access file.
describe('partner site permissions', () => {
    it('a role without ReadPartners or EditPartners is refused every site operation', async () => {
        const token = await staffToken('operator-a');
        const calls = [
            [SITES, { p: UNKNOWN_PARTNER }],
            [DEFECTS, undefined],
            [REGISTRY, undefined],
            [LINK, { p: UNKNOWN_PARTNER, s: seed().points['a-own'] }],
            [UNLINK, { p: UNKNOWN_PARTNER, s: seed().points['a-own'] }],
        ] as const;
        for (const [query, variables] of calls) {
            expect((await admin(token, query, variables)).errors.join()).toMatch(DENIED);
        }
    });

    it.each(['manager-a', 'manager-b', 'head-a', 'director'] as const)(
        '%s gets an empty list for an unknown partner',
        async key => {
            const result = await admin<{ partnerSites: { totalItems: number; items: unknown[] } }>(
                await staffToken(key),
                SITES,
                { p: UNKNOWN_PARTNER },
            );
            expect(result.errors).toEqual([]);
            expect(result.data!.partnerSites).toEqual({ totalItems: 0, items: [] });
        },
    );

    it('writes on an unknown partner are refused for a holder of EditPartners', async () => {
        const result = await admin(await staffToken('director'), LINK, {
            p: UNKNOWN_PARTNER,
            s: seed().points['a-own'],
        });
        expect(result.errors.length).toBeGreaterThan(0);
    });
});

describe('site defect queue scope', () => {
    const ids = async (key: 'manager-a' | 'manager-b' | 'director'): Promise<Set<string>> => {
        const result = await admin<{ siteDefects: { items: { siteId: string }[] } }>(
            await staffToken(key),
            DEFECTS,
        );
        expect(result.errors).toEqual([]);
        return new Set(result.data!.siteDefects.items.map(i => i.siteId));
    };

    it('never lists a site of a counterparty outside the caller scope', async () => {
        const [a, b, all] = [await ids('manager-a'), await ids('manager-b'), await ids('director')];
        expect(b.has(seed().points['a-own'])).toBe(false);
        expect(a.has(seed().points['b-own'])).toBe(false);
        for (const id of [...a, ...b]) expect(all.has(id)).toBe(true);
    });

    it('a group filter only narrows the queue the caller already sees', async () => {
        for (const key of ['manager-a', 'manager-b', 'director'] as const) {
            const seen = await ids(key);
            const result = await admin<{ siteDefects: { items: { siteId: string }[] } }>(
                await staffToken(key),
                DEFECTS_IN_GROUP,
                { f: { counterpartyName: { notInGroup: ['no-such-group'] } } },
            );
            expect(result.errors, key).toEqual([]);
            for (const item of result.data!.siteDefects.items)
                expect(seen.has(item.siteId), key).toBe(true);
        }
    });
});

describe('site registry scope', () => {
    const ids = async (key: 'manager-a' | 'manager-b' | 'director'): Promise<Set<string>> => {
        const result = await admin<{ siteList: { items: { siteId: string }[] } }>(
            await staffToken(key),
            REGISTRY,
        );
        expect(result.errors).toEqual([]);
        return new Set(result.data!.siteList.items.map(i => i.siteId));
    };

    it('never lists a site of a counterparty outside the caller scope', async () => {
        const [a, b, all] = [await ids('manager-a'), await ids('manager-b'), await ids('director')];
        expect(b.has(seed().points['a-own'])).toBe(false);
        expect(a.has(seed().points['b-own'])).toBe(false);
        expect(a.has(seed().points['a-own'])).toBe(true);
        for (const id of [...a, ...b]) expect(all.has(id)).toBe(true);
    });
});
