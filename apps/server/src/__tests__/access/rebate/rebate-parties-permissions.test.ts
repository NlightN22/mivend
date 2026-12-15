import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const UUID = randomUUID();
const WRITES: Array<[string, string]> = [
    [
        'setRebateAgreementRecipient',
        `mutation($u: String!) { setRebateAgreementRecipient(uuid: $u, counterpartyId: "1") { uuid } }`,
    ],
    [
        'setRebateParticipationRecipient',
        `mutation($u: String!) { setRebateParticipationRecipient(programUuid: $u, partnerUuid: $u, counterpartyId: "1") { uuid } }`,
    ],
    [
        'publishRebateProgram',
        `mutation($u: String!) { publishRebateProgram(uuid: $u, published: true) { uuid } }`,
    ],
    [
        'publishRebateParticipation',
        `mutation($u: String!) { publishRebateParticipation(programUuid: $u, partnerUuid: $u, published: true) { uuid } }`,
    ],
];

// Reading rebates never names a recipient or publishes anything.
describe('rebate recipient and publication permissions', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    let root: string;
    let readOnly: string;
    let roleId: string;
    let adminId: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const code = 'rebate-parties-read';
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions: ['ReadRebate'] } },
        );
        roleId = role.createRole.id;
        const email = `${code}@access.test`;
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Rebate',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [roleId],
                },
            },
        );
        adminId = made.createAdministrator.id;
        readOnly = await login(base(), 'admin-api', email, password);
    });

    afterAll(async () => {
        await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
            id: adminId,
        });
        await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id: roleId });
    });

    it.each(WRITES)('refuses %s with ReadRebate only', async (_name, query) => {
        const result = await admin(readOnly, query, { u: UUID });
        expect(result.errors.join()).toMatch(DENIED);
    });
});
