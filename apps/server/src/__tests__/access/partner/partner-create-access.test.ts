import { describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;

// Every case is a refusal, so none depends on which seed counterparties already have a partner.
const input = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    counterpartyId: seed().counterparties['a-free'],
    responsibleAdministratorId: seed().admins['head-a'],
    ...extra,
});

describe('manual partner creation access', () => {
    it('lets a CreatePartner holder without EditPartners past the permission gate', async () => {
        const result = await admin(await staffToken('manager-a'), CREATE, { i: input() });
        expect(result.errors.join()).not.toMatch(DENIED);
    });

    it('refuses a counterparty outside the editor scope', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ counterpartyId: seed().counterparties['b-own'] }),
        });
        expect(result.errors).not.toEqual([]);
    });

    it('refuses a site outside the editor scope', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ siteIds: [seed().points['b-own']] }),
        });
        expect(result.errors).not.toEqual([]);
    });

    it('refuses a creation without the responsible manager', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ responsibleAdministratorId: null }),
        });
        expect(result.errors.join()).toMatch(/responsible manager is required/i);
    });

    it('refuses a responsible manager outside the editor team', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ responsibleAdministratorId: seed().admins['manager-b'] }),
        });
        expect(result.errors.join()).toMatch(/outside your team/i);
    });
});
