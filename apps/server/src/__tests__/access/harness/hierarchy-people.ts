import { Client } from 'pg';
import { inject } from 'vitest';

import { DEPARTMENTS, STAFF_PASSWORD, staffEmail, type ActorKey } from '../seed/fixture-plan';
import { admin, staffToken } from './actors';
import { gqlOk, login } from './graphql';
import { testDbConnection } from './test-database';

export interface HierarchyPerson {
    id: string;
    token: string;
    erpId: string;
}

// A manager of department B who reports to the given head, and one who reports to nobody: the shape where the head's area crosses departments.
// The employee-manager stream is Kafka-only, so its rows and the ERP ids are written to the throwaway access database directly.
export class HierarchyPeople {
    private readonly suffix = Math.random().toString(36).slice(2, 8);
    private readonly adminIds: string[] = [];
    private readonly erpIds: string[] = [];

    async person(label: string, headKey: ActorKey | null): Promise<HierarchyPerson> {
        const root = await staffToken('superadmin');
        const base = inject('accessBaseUrl');
        const roles = await gqlOk<{ roles: { items: { id: string; code: string }[] } }>(
            base,
            'admin-api',
            `{ roles(options: { take: 50 }) { items { id code } } }`,
            undefined,
            root,
        );
        const roleId = roles.roles.items.find(r => r.code === 'manager')?.id;
        const email = `hier-${label}-${this.suffix}@access.test`;
        const created = await gqlOk<{ createAdministrator: { id: string } }>(
            base,
            'admin-api',
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Hier',
                    lastName: label,
                    emailAddress: email,
                    password: STAFF_PASSWORD,
                    roleIds: [roleId],
                },
            },
            root,
        );
        const id = created.createAdministrator.id;
        this.adminIds.push(id);
        const erpId = `access-hier-${label}-${this.suffix}`;
        this.erpIds.push(erpId);
        await this.sql(async client => {
            await client.query(
                `UPDATE administrator SET "customFieldsErpid" = $1, "customFieldsDepartmentid" = $2 WHERE id = $3`,
                [erpId, DEPARTMENTS.b, id],
            );
            if (headKey)
                await client.query(
                    `INSERT INTO employee_manager ("erpId", "managerErpIds", "sourceVersion", "isActive", "isDeleted")
                     VALUES ($1, ARRAY[(SELECT "customFieldsErpid" FROM administrator WHERE "emailAddress" = $2)]::varchar[], '1', true, false)`,
                    [erpId, staffEmail(headKey)],
                );
        });
        return { id, erpId, token: await login(base, 'admin-api', email, STAFF_PASSWORD) };
    }

    async cleanup(): Promise<void> {
        const root = await staffToken('superadmin');
        for (const id of this.adminIds)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        await this.sql(client =>
            client.query(`DELETE FROM employee_manager WHERE "erpId" = ANY($1::text[])`, [
                this.erpIds,
            ]),
        );
    }

    private async sql(run: (client: Client) => Promise<unknown>): Promise<void> {
        const client = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
        await client.connect();
        try {
            await run(client);
        } finally {
            await client.end();
        }
    }
}
