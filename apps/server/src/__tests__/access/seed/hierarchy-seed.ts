import { Client } from 'pg';

import { testDbConnection } from '../harness/test-database';
import { STAFF, staffEmail } from './fixture-plan';

// The employee-manager stream is Kafka-only, so the rows are inserted directly (and the staff ERP ids, which the employee import does not set); throwaway access DB only.
// Each team manager reports to the head of the same team; the heads and the director have no row, so their team is themselves.
const REPORTS_TO: Array<[string, string]> = [
    ['manager-a', 'head-a'],
    ['manager-b', 'head-b'],
];

export async function seedHierarchy(database: string): Promise<void> {
    const client = new Client({ ...testDbConnection(), database });
    await client.connect();
    try {
        // The department custom field has no Admin API input (it is read-only there) and no ERP stream carries it now.
        for (const staff of STAFF)
            await client.query(
                `UPDATE administrator SET "customFieldsDepartmentid" = $1 WHERE "emailAddress" = $2`,
                [staff.department, staffEmail(staff.key)],
            );
        for (const staff of STAFF.filter(({ key }) =>
            REPORTS_TO.some(pair => pair.includes(key)),
        )) {
            await client.query(
                `UPDATE administrator SET "customFieldsErpid" = $1 WHERE "emailAddress" = $2`,
                [`access-emp-${staff.key}`, staffEmail(staff.key)],
            );
        }
        for (const [manager, head] of REPORTS_TO) {
            await client.query(
                `INSERT INTO employee_manager ("erpId", "managerErpIds", "sourceVersion", "isActive", "isDeleted")
                 VALUES ($1, ARRAY[$2]::varchar[], '1', true, false)`,
                [`access-emp-${manager}`, `access-emp-${head}`],
            );
        }
    } finally {
        await client.end();
    }
}
