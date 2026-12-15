import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const OWNER = `query($id: ID!) { partnerOwner(partnerId: $id) { ownerAdministratorId source visibleVia history { positionName } } }`;
const SET = `mutation($p: ID!, $a: ID!) { setPartnerOwner(partnerId: $p, administratorId: $a) { ownerAdministratorId source } }`;
const CLEAR = `mutation($p: ID!) { clearPartnerOwner(partnerId: $p) { source } }`;

type Key = 'own' | 'foreign' | 'team';
const ids = {} as Record<Key, string>;

// The partner owner card follows the partner scope: the owner and everybody above them in the reporting chain.
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-own', 'a-free', 'b-team']);
    const make = async (key: Key, counterparty: string, owner: ActorKey): Promise<void> => {
        const result = await admin<{ createPartner: { id: string } }>(director, CREATE, {
            i: {
                counterpartyId: seed().counterparties[counterparty as 'a-own'],
                name: `Access owner ${key}`,
                responsibleAdministratorId: seed().admins[owner],
            },
        });
        expect(result.errors).toEqual([]);
        ids[key] = result.data!.createPartner.id;
    };
    await make('own', 'a-own', 'manager-a');
    await make('foreign', 'b-team', 'manager-b');
    await make('team', 'a-free', 'head-a');
});

afterAll(async () => {
    await restoreToSeedPartner(
        await staffToken('director'),
        [ids.own, ids.foreign].filter(Boolean),
    );
});

const card = (
    token: string,
    id: string,
): ReturnType<typeof admin<{ partnerOwner: { visibleVia: string } | null }>> =>
    admin(token, OWNER, { id });

describe('partner owner card visibility', () => {
    it.each([
        ['manager-a', { own: 'own', team: null, foreign: null }],
        ['head-a', { own: 'team', team: 'own', foreign: null }],
        ['director', { own: 'all', team: 'all', foreign: 'all' }],
    ] as const)(
        '%s reads the card only inside its scope and sees how it reaches it',
        async (actor, expected) => {
            const token = await staffToken(actor);
            for (const key of Object.keys(expected) as Key[]) {
                const result = await card(token, ids[key]);
                expect(result.errors).toEqual([]);
                expect(result.data!.partnerOwner?.visibleVia ?? null, `${actor} ${key}`).toBe(
                    expected[key],
                );
            }
        },
    );

    it('gives a linked reader no owner card', async () => {
        const token = await staffToken('operator-a');
        for (const id of Object.values(ids)) {
            const result = await card(token, id);
            expect(result.errors).toEqual([]);
            expect(result.data!.partnerOwner).toBeNull();
        }
    });
});

describe('partner owner writes', () => {
    it('are refused to a reader, and to an editor outside the reporting scope', async () => {
        const reader = await admin(await staffToken('manager-a'), SET, {
            p: ids.own,
            a: seed().admins['manager-a'],
        });
        expect(reader.errors.join()).toMatch(DENIED);
        const head = await staffToken('head-a');
        const outside = await admin(head, SET, { p: ids.foreign, a: seed().admins['head-a'] });
        expect(outside.errors).not.toEqual([]);
        const handOver = await admin(head, SET, { p: ids.team, a: seed().admins['manager-b'] });
        expect(handOver.errors).not.toEqual([]);
    });

    it('let a head assign a subordinate, who then sees the partner, and clearing needs the whole company', async () => {
        const head = await staffToken('head-a');
        const set = await admin<{
            setPartnerOwner: { ownerAdministratorId: string; source: string };
        }>(head, SET, { p: ids.team, a: seed().admins['manager-a'] });
        expect(set.errors).toEqual([]);
        expect(set.data!.setPartnerOwner).toEqual({
            ownerAdministratorId: seed().admins['manager-a'],
            source: 'override',
        });
        const seen = await card(await staffToken('manager-a'), ids.team);
        expect(seen.data!.partnerOwner).not.toBeNull();
        const headClear = await admin(head, CLEAR, { p: ids.team });
        expect(headClear.errors).not.toEqual([]);
        const cleared = await admin(await staffToken('director'), CLEAR, { p: ids.team });
        expect(cleared.errors).toEqual([]);
        const gone = await card(await staffToken('manager-a'), ids.team);
        expect(gone.data!.partnerOwner).toBeNull();
    });
});
