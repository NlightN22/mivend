import { gqlOk } from '../harness/graphql';
import type { ImportTarget } from './erp-import-seed';
import { STAFF, STAFF_PASSWORD, staffEmail } from './fixture-plan';

export async function seedStaff(target: ImportTarget, superadmin: string): Promise<void> {
    const roles = await gqlOk<{ roles: { items: { id: string; code: string }[] } }>(
        target.baseUrl,
        'admin-api',
        `{ roles(options: { take: 50 }) { items { id code } } }`,
        undefined,
        superadmin,
    );
    const roleId = new Map(roles.roles.items.map(r => [r.code, r.id]));
    // A bare SuperAdmin role has no scope row (own scope); every contour's superadmin is also portal-admin.
    const me = await gqlOk<{ activeAdministrator: { id: string } }>(
        target.baseUrl,
        'admin-api',
        `{ activeAdministrator { id } }`,
        undefined,
        superadmin,
    );
    await gqlOk(
        target.baseUrl,
        'admin-api',
        `mutation($input: UpdateAdministratorInput!) { updateAdministrator(input: $input) { id } }`,
        {
            input: {
                id: me.activeAdministrator.id,
                roleIds: [roleId.get('__super_admin_role__'), roleId.get('portal-admin')],
            },
        },
        superadmin,
    );
    for (const staff of STAFF) {
        const id = roleId.get(staff.role);
        if (!id) throw new Error(`Role ${staff.role} is not provisioned`);
        await gqlOk(
            target.baseUrl,
            'admin-api',
            `mutation($input: CreateAdministratorInput!) { createAdministrator(input: $input) { id } }`,
            {
                input: {
                    firstName: 'Access',
                    lastName: staff.key,
                    emailAddress: staffEmail(staff.key),
                    password: STAFF_PASSWORD,
                    roleIds: [id],
                },
            },
            superadmin,
        );
    }
}
