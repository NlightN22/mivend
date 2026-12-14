import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { counterpartyErpId, counterpartyName } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const RENAME = `mutation($id: ID!, $i: PartnerInput!) { updatePartner(id: $id, input: $i) { id } }`;
const LIST = `query($f: PartnerFilterParameter) { partners(options: { take: 100, filter: $f }) { items { id } } }`;
const ONE = `query($id: ID!) { partner(id: $id) { id counterpartyCount limitedView reviewReason creditLimitAmount creditTermDays responsibleAdministratorId responsibleName } }`;
const LINKED = `query($id: ID!) { partnerCounterparties(partnerId: $id) { totalItems items { erpId } } }`;
const SITES = `query($p: ID!) { partnerSites(partnerId: $p) { items { siteId } } }`;
const REGISTRY = `{ siteList(options: { take: 200 }) { items { siteId partners { id } } } }`;
const SEARCH = `query($t: String!) { globalSearch(term: $t, limitPerKind: 10) { kind items { id } } }`;
const OWNER = `query($p: ID!) { partnerOwner(partnerId: $p) { ownerAdministratorId } }`;
const STATES = `query($ids: [ID!]!) { partnerLifecycleStates(partnerIds: $ids) { partnerId } }`;
const TRANSITIONS = `query($id: ID!) { partnerLifecycleTransitions(partnerId: $id) { totalItems } }`;
const COMMITMENTS = `query($ids: [ID!]!) { partnerCommitmentSummaries(partnerIds: $ids) { partnerId counterpartiesVisible } }`;
const CREDIT_CHANGES = `query($id: ID!) { partnerCreditChangeRequests(partnerId: $id) { id } }`;
const SIMILAR = `{ similarNamePartners(take: 50) { totalItems } }`;
const OVERLAPS = `{ partnerTaxIdOverlaps(take: 50) { totalItems } }`;
const CURRENT = `query($e: [String!]) { counterparties(options: { take: 5, erpIds: $e }) { items { currentPartner { id } } } }`;

let mixed: string;
let hidden: string;

// operator-a sees a-own (its branch) but neither b-team nor the branchless `none`.
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-own', 'b-team', 'none']);
    const make = async (key: 'a-own' | 'none', name: string): Promise<string> => {
        const result = await admin<{ createPartner: { id: string } }>(director, CREATE, {
            i: {
                counterpartyId: seed().counterparties[key],
                name,
                responsibleAdministratorId: seed().admins['manager-a'],
            },
        });
        expect(result.errors).toEqual([]);
        return result.data!.createPartner.id;
    };
    mixed = await make('a-own', 'Access linked mixed');
    hidden = await make('none', 'Access linked hidden');
    const link = await admin(director, LINK, { p: mixed, c: seed().counterparties['b-team'] });
    expect(link.errors).toEqual([]);
});

afterAll(async () => {
    await restoreToSeedPartner(await staffToken('director'), [mixed, hidden].filter(Boolean));
});

const ask = async <T>(query: string, variables?: Record<string, unknown>): Promise<T> => {
    const result = await admin<T>(await staffToken('operator-a'), query, variables);
    expect(result.errors).toEqual([]);
    return result.data!;
};

describe('linked partner scope of the operator', () => {
    const listed = async (filter?: Record<string, unknown>): Promise<string[]> =>
        (
            await ask<{ partners: { items: { id: string }[] } }>(LIST, { f: filter })
        ).partners.items.map(i => i.id);

    it('sees a partner only through a counterparty it sees', async () => {
        const ids = await listed();
        expect(ids).toContain(mixed);
        expect(ids).not.toContain(hidden);
        expect((await ask<{ partner: null }>(ONE, { id: hidden })).partner).toBeNull();
    });

    it('gets the visible counterparty only and no partner-wide figure', async () => {
        const { partner } = await ask<{ partner: Record<string, unknown> }>(ONE, { id: mixed });
        expect(partner).toMatchObject({
            counterpartyCount: 1,
            limitedView: true,
            reviewReason: '',
            creditLimitAmount: null,
            creditTermDays: null,
            responsibleAdministratorId: null,
            responsibleName: null,
        });
        const operator = await staffToken('operator-a');
        const byOwner = await admin<{ partners: { items: unknown[] } }>(operator, LIST, {
            f: { responsibleId: { eq: String(seed().admins['manager-a']) } },
        });
        expect(byOwner.errors).toEqual([]);
        expect(byOwner.data!.partners.items).toEqual([]);
        const linked = await ask<{ partnerCounterparties: unknown }>(LINKED, { id: mixed });
        expect(linked.partnerCounterparties).toEqual({
            totalItems: 1,
            items: [{ erpId: counterpartyErpId('a-own') }],
        });
    });

    it('cannot find a partner by a counterparty it does not see', async () => {
        const hiddenName = { counterpartyName: { contains: counterpartyName('b-team') } };
        expect(await listed(hiddenName)).not.toContain(mixed);
        const hits = async (term: string): Promise<string[]> =>
            (
                await ask<{ globalSearch: { kind: string; items: { id: string }[] }[] }>(SEARCH, {
                    t: term,
                })
            ).globalSearch
                .filter(g => g.kind === 'partner')
                .flatMap(g => g.items.map(i => i.id));
        expect(await hits(counterpartyName('b-team'))).not.toContain(mixed);
        expect(await hits(counterpartyName('a-own'))).toContain(mixed);
        expect(await hits('Access linked hidden')).toEqual([]);
    });

    it('shows sites and the current partner inside the same rule', async () => {
        const sites = await ask<{ partnerSites: { items: { siteId: string }[] } }>(SITES, {
            p: mixed,
        });
        const own = sites.partnerSites.items.map(i => i.siteId);
        expect(own).toContain(seed().points['a-own']);
        const registry = await ask<{
            siteList: { items: { siteId: string; partners: { id: string }[] }[] };
        }>(REGISTRY);
        const partners = registry.siteList.items.flatMap(i => i.partners.map(p => p.id));
        expect(partners).toContain(mixed);
        expect(partners).not.toContain(hidden);
        const current = await ask<{ counterparties: { items: unknown[] } }>(CURRENT, {
            e: [counterpartyErpId('a-own')],
        });
        expect(current.counterparties.items).toEqual([{ currentPartner: { id: mixed } }]);
    });

    it('gets no owner card, lifecycle, credit history or defect group', async () => {
        expect((await ask<{ partnerOwner: null }>(OWNER, { p: mixed })).partnerOwner).toBeNull();
        expect(await ask(STATES, { ids: [mixed] })).toEqual({ partnerLifecycleStates: [] });
        expect(await ask(TRANSITIONS, { id: mixed })).toEqual({
            partnerLifecycleTransitions: { totalItems: 0 },
        });
        expect(await ask(CREDIT_CHANGES, { id: mixed })).toEqual({
            partnerCreditChangeRequests: [],
        });
        expect(await ask(SIMILAR)).toEqual({ similarNamePartners: { totalItems: 0 } });
        expect(await ask(OVERLAPS)).toEqual({ partnerTaxIdOverlaps: { totalItems: 0 } });
        const summaries = await ask<{
            partnerCommitmentSummaries: { partnerId: string; counterpartiesVisible: number }[];
        }>(COMMITMENTS, { ids: [mixed, hidden] });
        for (const row of summaries.partnerCommitmentSummaries) {
            expect(row).toEqual({ partnerId: mixed, counterpartiesVisible: 1 });
        }
    });

    it('never writes', async () => {
        const token = await staffToken('operator-a');
        for (const [query, variables] of [
            [RENAME, { id: mixed, i: { name: 'Hijacked' } }],
            [LINK, { p: mixed, c: seed().counterparties['a-free'] }],
        ] as const) {
            expect((await admin(token, query, variables)).errors.join()).toMatch(DENIED);
        }
    });
});
