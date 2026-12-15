import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const PREVIEW = `query($i: PartnerCreditChangeInput!) { partnerCreditChangePreview(input: $i) { valid currency } }`;
const REQUEST = `mutation($i: PartnerCreditChangeInput!) { requestPartnerCreditChange(input: $i) { id } }`;
const LIST = `query($id: ID!) { partnerCreditChangeRequests(partnerId: $id) { id } }`;
const PARTNERS = `{ partners(options: { take: 1 }) { items { id } } }`;
const CHANGE = { requestedAmount: '99999999', requestedTermDays: 3650 };
const JUSTIFICATION = 'Access probe: the request must be refused before anything is written';

// Rights decide who may preview, file and list a partner credit change; scope decides which partner is visible.
describe('partner credit change access', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-credit-change-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let partnerId: string;

    async function actor(label: string, permissions: string[], scope: string): Promise<string> {
        const code = `probe-partner-credit-change-${label}-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ partner: scope }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Credit',
                    lastName: label,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(account.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const list = await admin<{ partners: { items: { id: string }[] } }>(root, PARTNERS);
        partnerId = list.data!.partners.items[0].id;
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    const input = (): Record<string, unknown> => ({
        i: { partnerId, ...CHANGE, justification: JUSTIFICATION },
    });

    it('a holder of ReadPartners only is refused the preview and the request', async () => {
        const token = await actor('read', ['ReadPartners', 'ReadCounterpartyCredit'], 'all');
        for (const query of [PREVIEW, REQUEST]) {
            expect((await admin(token, query, input())).errors.join()).toMatch(DENIED);
        }
    });

    it('EditPartners without ReadCounterpartyCredit is refused: the figures are credit data', async () => {
        const token = await actor('nocredit', ['ReadPartners', 'EditPartners'], 'all');
        for (const query of [PREVIEW, REQUEST]) {
            expect((await admin(token, query, input())).errors.join()).toMatch(
                /not currently authorized|forbidden/i,
            );
        }
    });

    it('a holder of EditPartners and ReadCounterpartyCredit previews a visible partner', async () => {
        const token = await actor(
            'edit',
            ['ReadPartners', 'EditPartners', 'ReadCounterpartyCredit'],
            'all',
        );
        const result = await admin<{ partnerCreditChangePreview: { valid: boolean } }>(
            token,
            PREVIEW,
            input(),
        );
        expect(result.errors).toEqual([]);
        expect(typeof result.data!.partnerCreditChangePreview.valid).toBe('boolean');
    });

    it('a partner outside the scope answers like a missing one and lists nothing', async () => {
        const token = await actor(
            'own',
            ['ReadPartners', 'EditPartners', 'ReadCounterpartyCredit'],
            'own',
        );
        const preview = await admin(token, PREVIEW, input());
        expect(preview.errors.join()).toMatch(/not.found|could be found/i);
        const list = await admin<{ partnerCreditChangeRequests: unknown[] }>(token, LIST, {
            id: partnerId,
        });
        expect(list.errors).toEqual([]);
        expect(list.data!.partnerCreditChangeRequests).toEqual([]);
    });

    it('a linked reader gets no credit change request', async () => {
        const result = await admin<{ partnerCreditChangeRequests: unknown[] }>(
            await staffToken('operator-a'),
            LIST,
            { id: partnerId },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.partnerCreditChangeRequests).toEqual([]);
    });
});
