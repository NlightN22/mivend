import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const REPORT = `{ flatDiscountReport(options: { take: 100 }) { totalItems items {
    partnerId partnerNumber partnerName counterpartyCount } } }`;
const baseUrl = (): string => inject('accessBaseUrl');
const created: { roleId: string; adminId: string }[] = [];

async function actor(code: string, permissions: string[]): Promise<string> {
    const superadmin = await staffToken('superadmin');
    const role = await gqlOk<{ createRole: { id: string } }>(
        baseUrl(),
        'admin-api',
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        { i: { code, description: code, permissions } },
        superadmin,
    );
    const email = `${code}@access.test`;
    const account = await gqlOk<{ createAdministrator: { id: string } }>(
        baseUrl(),
        'admin-api',
        `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
        {
            i: {
                firstName: code,
                lastName: 'Probe',
                emailAddress: email,
                password: 'probe-pass-12345',
                roleIds: [role.createRole.id],
            },
        },
        superadmin,
    );
    created.push({ roleId: role.createRole.id, adminId: account.createAdministrator.id });
    return login(baseUrl(), 'admin-api', email, 'probe-pass-12345');
}

describe('the flat discounts report and the partners right', () => {
    let withNames: string;
    let withoutNames: string;

    beforeAll(async () => {
        withNames = await actor('probe-flat-names', ['ReadCatalog', 'ReadCounterparty']);
        withoutNames = await actor('probe-flat-nonames', ['ReadCatalog']);
    });

    afterAll(async () => {
        const superadmin = await staffToken('superadmin');
        for (const { roleId, adminId } of created) {
            await admin(
                superadmin,
                `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`,
                { id: adminId },
            );
            await admin(superadmin, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, {
                id: roleId,
            });
        }
    });

    it('client names without the partners right: no partner id, number or name', async () => {
        const result = await admin<{
            flatDiscountReport: { items: Record<string, unknown>[] };
        }>(withNames, REPORT);
        expect(result.errors).toEqual([]);
        for (const item of result.data!.flatDiscountReport.items) {
            expect(item).toMatchObject({ partnerId: null, partnerNumber: null, partnerName: null });
        }
    });

    it('no client names right: the report is refused', async () => {
        const result = await admin(withoutNames, REPORT);
        expect(result.errors.length).toBeGreaterThan(0);
    });
});
