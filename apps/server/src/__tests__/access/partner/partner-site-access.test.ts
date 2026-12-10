import { beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const LINK = `mutation($p: ID!, $s: ID!) { linkPartnerSite(partnerId: $p, siteId: $s) { totalItems } }`;
const UNLINK = `mutation($p: ID!, $s: ID!) { unlinkPartnerSite(partnerId: $p, siteId: $s) { totalItems } }`;
const SITES = `query($p: ID!) { partnerSites(partnerId: $p) { totalItems items { siteId number address defects } } }`;
const DEFECTS = `{ siteDefects(take: 200) { totalItems items { siteId defects } } }`;

let partnerId = '';
const own = (): string => seed().points['a-own'];
const foreign = (): string => seed().points['b-own'];

// The partner sits on the otherwise unused counterparty 'none'; its sites are the seed points of a-own and b-own.
beforeAll(async () => {
    const director = await staffToken('director');
    const created = await admin<{ createPartner: { id: string } }>(director, CREATE, {
        i: {
            counterpartyId: seed().counterparties['none'],
            name: 'Access partner sites',
            responsibleAdministratorId: seed().admins['manager-a'],
        },
    });
    expect(created.errors).toEqual([]);
    partnerId = created.data!.createPartner.id;
    for (const siteId of [own(), foreign()]) {
        const link = await admin(director, LINK, { p: partnerId, s: siteId });
        expect(link.errors).toEqual([]);
    }
});

describe('partner sites by scope', () => {
    it('the director sees both sites, the owner only the site of a counterparty it sees', async () => {
        const read = async (key: 'director' | 'manager-a'): Promise<string[]> => {
            const result = await admin<{
                partnerSites: { items: { siteId: string }[] };
            }>(await staffToken(key), SITES, { p: partnerId });
            expect(result.errors).toEqual([]);
            return result.data!.partnerSites.items.map(i => i.siteId).sort();
        };
        expect(await read('director')).toEqual([own(), foreign()].sort());
        expect(await read('manager-a')).toEqual([own()]);
    });

    it('a manager outside the partner scope gets an empty list', async () => {
        const result = await admin<{ partnerSites: { totalItems: number } }>(
            await staffToken('manager-b'),
            SITES,
            { p: partnerId },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.partnerSites.totalItems).toBe(0);
    });

    it('a role without ReadPartners is refused the reads and the defect queue', async () => {
        const token = await staffToken('operator-a');
        for (const [query, variables] of [
            [SITES, { p: partnerId }],
            [DEFECTS, undefined],
        ] as const) {
            expect((await admin(token, query, variables)).errors.join()).toMatch(DENIED);
        }
    });

    it('the defect queue never returns a site of a counterparty outside the scope', async () => {
        const ids = async (key: 'director' | 'manager-b'): Promise<string[]> => {
            const result = await admin<{ siteDefects: { items: { siteId: string }[] } }>(
                await staffToken(key),
                DEFECTS,
            );
            expect(result.errors).toEqual([]);
            return result.data!.siteDefects.items.map(i => i.siteId);
        };
        const visible = new Set(await ids('manager-b'));
        expect(visible.has(own())).toBe(false);
        expect((await ids('director')).length).toBeGreaterThanOrEqual(visible.size);
    });
});

describe('partner site writes', () => {
    it('refuse a manager that cannot write the partner', async () => {
        const result = await admin(await staffToken('manager-b'), LINK, {
            p: partnerId,
            s: foreign(),
        });
        expect(result.errors.length).toBeGreaterThan(0);
        const unlink = await admin(await staffToken('manager-b'), UNLINK, {
            p: partnerId,
            s: foreign(),
        });
        expect(unlink.errors.length).toBeGreaterThan(0);
    });

    it('answer a site of a hidden counterparty like a missing one', async () => {
        const result = await admin(await staffToken('manager-a'), LINK, {
            p: partnerId,
            s: foreign(),
        });
        expect(result.errors.join()).toMatch(/not found|Site/i);
    });
});
