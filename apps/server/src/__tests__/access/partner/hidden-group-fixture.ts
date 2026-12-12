import { inject } from 'vitest';
import { Client } from 'pg';

import { testDbConnection } from '../harness/test-database';
import { COUNTERPARTIES, counterpartyErpId, type CounterpartyKey } from '../seed/fixture-plan';

export const GROUP_A = { erpId: 'access-hidden-grp-a', name: 'Access hidden group A' };
export const GROUP_B = { erpId: 'access-hidden-grp-b', name: 'Access hidden group B' };
export const MANAGER = {
    a: 'access-hidden-mgr-a',
    b: 'access-hidden-mgr-b',
    none: 'access-hidden-mgr-n',
};

// a-own is seen by manager-a, b-own by manager-b, none only by the whole-company director; none shares b-own's group.
export const HIDDEN_FACTS: { key: CounterpartyKey; group: typeof GROUP_A; manager: string }[] = [
    { key: 'a-own', group: GROUP_A, manager: MANAGER.a },
    { key: 'b-own', group: GROUP_B, manager: MANAGER.b },
    { key: 'none', group: GROUP_B, manager: MANAGER.none },
];

const KEYS = HIDDEN_FACTS.map(f => counterpartyErpId(f.key));
const seedInn = (key: CounterpartyKey): string =>
    `00000000${COUNTERPARTIES.findIndex(c => c.key === key) + 10}`;

async function onAccessDb(run: (db: Client) => Promise<void>): Promise<void> {
    const db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await db.connect();
    try {
        await run(db);
    } finally {
        await db.end();
    }
}

// The ERP group mirror and the ERP manager id arrive only from the ERP stream, so they are written on the throwaway access database.
export async function applyHiddenFacts(defects: {
    taxId?: boolean;
    sites?: boolean;
}): Promise<void> {
    await onAccessDb(async db => {
        for (const g of [GROUP_A, GROUP_B])
            await db.query(
                `INSERT INTO counterparty_group_erp ("erpId", "name") VALUES ($1, $2)
                 ON CONFLICT ("erpId") DO UPDATE SET "name" = $2, "isDeleted" = false`,
                [g.erpId, g.name],
            );
        for (const f of HIDDEN_FACTS) {
            await db.query(
                `UPDATE counterparty SET "erpGroupLabel" = $2, "managerErpId" = $3,
                    "inn" = CASE WHEN $4::boolean THEN NULL ELSE "inn" END WHERE "erpId" = $1`,
                [counterpartyErpId(f.key), f.group.erpId, f.manager, defects.taxId ?? false],
            );
        }
        if (defects.sites)
            await db.query(
                `UPDATE trading_point SET latitude = NULL, longitude = NULL WHERE "counterpartyId" IN (
                    SELECT id FROM counterparty WHERE "erpId" = ANY($1))`,
                [KEYS],
            );
    });
}

// Back to the seed values (not "what was found"), so a run that failed half way is repaired too.
export async function restoreHiddenFacts(): Promise<void> {
    await onAccessDb(async db => {
        for (const f of HIDDEN_FACTS)
            await db.query(
                `UPDATE counterparty SET "erpGroupLabel" = NULL, "managerErpId" = NULL, "inn" = $2 WHERE "erpId" = $1`,
                [counterpartyErpId(f.key), seedInn(f.key)],
            );
        await db.query(
            `UPDATE trading_point SET latitude = 10, longitude = 10 WHERE "counterpartyId" IN (
                SELECT id FROM counterparty WHERE "erpId" = ANY($1))`,
            [KEYS],
        );
        await db.query(`DELETE FROM counterparty_group_erp WHERE "erpId" = ANY($1)`, [
            [GROUP_A.erpId, GROUP_B.erpId],
        ]);
    });
}
