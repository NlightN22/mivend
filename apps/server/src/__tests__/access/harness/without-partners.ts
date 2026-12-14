import { inject } from 'vitest';

import { admin, staffToken } from './actors';
import { gqlOk, login } from './graphql';

// Every default role reads partners, so a refusal needs a role made for it.
export async function asRoleWithoutPartners<T>(run: (token: string) => Promise<T>): Promise<T> {
    const base = inject('accessBaseUrl');
    const root = await staffToken('superadmin');
    const code = `probe-without-partners-${Math.random().toString(36).slice(2, 10)}`;
    const password = 'without-partners-pass-1';
    const email = `${code}@access.test`;
    const role = await gqlOk<{ createRole: { id: string } }>(
        base,
        'admin-api',
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        {
            i: {
                code,
                description: code,
                permissions: ['ReadCounterparty', 'ReadCounterpartyCredit'],
            },
        },
        root,
    );
    let accountId: string | null = null;
    try {
        const account = await gqlOk<{ createAdministrator: { id: string } }>(
            base,
            'admin-api',
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Probe',
                    lastName: 'NoPartners',
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
            root,
        );
        accountId = account.createAdministrator.id;
        return await run(await login(base, 'admin-api', email, password));
    } finally {
        if (accountId) {
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id: accountId,
            });
        }
        await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, {
            id: role.createRole.id,
        });
    }
}
