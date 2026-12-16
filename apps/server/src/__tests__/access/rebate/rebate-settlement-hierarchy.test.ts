import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { testDbConnection } from '../harness/test-database';
import type { ActorKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from '../partner/free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id uuid } }`;
const CARD = `query($u: String!) { rebateSettlement(uuid: $u) { uuid kind lineCount } }`;
const LINES = `query($u: String!) { rebateSettlementLines(uuid: $u, take: 5) { totalItems } }`;
const BY_PARTNER = `query($u: String!) { rebateAgreementsOfPartner(partnerUuid: $u) { uuid } }`;
const REGISTER = `query { rebateSettlementsRegister(options: { take: 50 }) { items { uuid } } }`;
const ERP_ANOMALIES = `query { rebateErpAnomalies(options: { take: 50 }) { items { settlementUuid anomaly } } }`;
const ERP_SUMMARY = `query { rebateErpSummary { rows { count } } }`;
const SUBMIT = `mutation($u: String!) { submitRebateSettlement(uuid: $u, revision: 0) { uuid } }`;

type Key = 'own' | 'team' | 'foreign';
const partners = {} as Record<Key, { id: string; uuid: string }>;
const settlements = {} as Record<Key, string>;

async function onAccessDb(run: (db: Client) => Promise<void>): Promise<void> {
    const db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await db.connect();
    try {
        await run(db);
    } finally {
        await db.end();
    }
}

// The manager of a partner prepares its settlements, so does everybody above in the reporting hierarchy; nobody else (never by department).
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-own', 'a-free', 'b-team']);
    const make = async (key: Key, counterparty: string, owner: ActorKey): Promise<void> => {
        const result = await admin<{ createPartner: { id: string; uuid: string } }>(
            director,
            CREATE,
            {
                i: {
                    counterpartyId: seed().counterparties[counterparty as 'a-own'],
                    name: `Access settlement ${key}`,
                    responsibleAdministratorId: seed().admins[owner],
                },
            },
        );
        expect(result.errors).toEqual([]);
        partners[key] = result.data!.createPartner;
    };
    await make('own', 'a-own', 'manager-a');
    await make('team', 'a-free', 'head-a');
    await make('foreign', 'b-team', 'manager-b');
    await onAccessDb(async db => {
        for (const key of Object.keys(partners) as Key[]) {
            const agreement = randomUUID();
            settlements[key] = randomUUID();
            const number = String(Math.floor(Math.random() * 1e9));
            await db.query(
                `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", currency, "templateUuid", "templateVersion", "periodFrom",
                    "periodTo", "settlementInterval", metric, scale, status, "createdAt", "updatedAt")
                 VALUES ($1, $2, $3, 'RUB', $1, 1, '2027-01-01', '2027-12-31', 'quarter', 'turnover', '[]', 'active', now(), now())`,
                [agreement, number, partners[key].uuid],
            );
            await db.query(
                `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo", "factBase",
                    "ratePercent", "settledBefore", amount, "createdAt", "updatedAt")
                 VALUES ($1, $2, $3, 1, '2027-01-01', '2027-03-31', 1000, 2, 0, 20, now(), now())`,
                [settlements[key], `9${number}`, agreement],
            );
        }
    });
});

afterAll(async () => {
    await onAccessDb(async db => {
        const ids = Object.values(partners).map(p => p.uuid);
        await db.query(
            `DELETE FROM rebate_settlement WHERE "agreementUuid" IN (SELECT uuid FROM rebate_agreement WHERE "partnerUuid" = ANY($1::uuid[]))`,
            [ids],
        );
        await db.query(`DELETE FROM rebate_agreement WHERE "partnerUuid" = ANY($1::uuid[])`, [ids]);
    });
    await restoreToSeedPartner(
        await staffToken('director'),
        [partners.own?.id, partners.team?.id, partners.foreign?.id].filter(Boolean),
    );
});

describe('settlement visibility follows the reporting hierarchy', () => {
    it.each([
        ['manager-a', { own: true, team: false, foreign: false }],
        ['head-a', { own: true, team: true, foreign: false }],
        ['manager-b', { own: false, team: false, foreign: true }],
        ['director', { own: true, team: true, foreign: true }],
    ] as const)(
        '%s opens a settlement only of its partners and subordinates',
        async (actor, seen) => {
            const token = await staffToken(actor);
            for (const key of Object.keys(seen) as Key[]) {
                const card = await admin<{ rebateSettlement: { uuid: string } | null }>(
                    token,
                    CARD,
                    {
                        u: settlements[key],
                    },
                );
                const byPartner = await admin(token, BY_PARTNER, { u: partners[key].uuid });
                const lines = await admin(token, LINES, { u: settlements[key] });
                if (seen[key]) {
                    expect(card.errors, `${actor} ${key}`).toEqual([]);
                    expect(card.data!.rebateSettlement?.uuid).toBe(settlements[key]);
                    expect(byPartner.errors).toEqual([]);
                    expect(lines.errors, `${actor} ${key} lines`).toEqual([]);
                } else {
                    expect(card.errors.join(), `${actor} ${key}`).toMatch(
                        /not currently authorized|forbidden/i,
                    );
                    expect(byPartner.errors.join()).toMatch(/not currently authorized|forbidden/i);
                    expect(lines.errors.join(), `${actor} ${key} lines`).toMatch(
                        /not currently authorized|forbidden/i,
                    );
                }
            }
        },
    );

    it('lists only the visible settlements in the register', async () => {
        for (const [actor, seen] of [
            ['manager-a', ['own']],
            ['head-a', ['own', 'team']],
            ['director', ['own', 'team', 'foreign']],
        ] as const) {
            const result = await admin<{
                rebateSettlementsRegister: { items: { uuid: string }[] };
            }>(await staffToken(actor), REGISTER);
            expect(result.errors).toEqual([]);
            const got = new Set(result.data!.rebateSettlementsRegister.items.map(i => i.uuid));
            for (const key of ['own', 'team', 'foreign'] as Key[])
                expect(got.has(settlements[key]), `${actor} ${key}`).toBe(
                    seen.includes(key as never),
                );
        }
    });

    it('lists the ERP exchange differences only of the visible settlements', async () => {
        const ids = Object.values(settlements);
        await onAccessDb(async db => {
            await db.query(
                `UPDATE rebate_settlement SET status = 'confirmed', "erpTransferStatus" = 'rejected' WHERE uuid = ANY($1::uuid[])`,
                [ids],
            );
        });
        try {
            for (const [actor, seen] of [
                ['manager-a', ['own']],
                ['head-a', ['own', 'team']],
                ['director', ['own', 'team', 'foreign']],
            ] as const) {
                const token = await staffToken(actor);
                const result = await admin<{
                    rebateErpAnomalies: { items: { settlementUuid: string }[] };
                }>(token, ERP_ANOMALIES);
                expect(result.errors).toEqual([]);
                const got = new Set(
                    result.data!.rebateErpAnomalies.items.map(i => i.settlementUuid),
                );
                for (const key of ['own', 'team', 'foreign'] as Key[])
                    expect(got.has(settlements[key]), `${actor} ${key}`).toBe(
                        seen.includes(key as never),
                    );
                const summary = await admin<{
                    rebateErpSummary: { rows: { count: number }[] };
                }>(token, ERP_SUMMARY);
                expect(summary.errors).toEqual([]);
            }
        } finally {
            await onAccessDb(async db => {
                await db.query(
                    `UPDATE rebate_settlement SET status = 'created', "erpTransferStatus" = 'not_sent' WHERE uuid = ANY($1::uuid[])`,
                    [ids],
                );
            });
        }
    });

    it('lets the manager and the head prepare, and refuses a manager of another team', async () => {
        const refused = await admin(await staffToken('manager-b'), SUBMIT, { u: settlements.own });
        expect(refused.errors.join()).toMatch(/not currently authorized|forbidden/i);
        const other = await admin(await staffToken('manager-a'), SUBMIT, {
            u: settlements.foreign,
        });
        expect(other.errors.join()).toMatch(/not currently authorized|forbidden/i);
        for (const actor of ['manager-a', 'head-a'] as const) {
            const result = await admin(await staffToken(actor), SUBMIT, { u: settlements.own });
            expect(result.errors.join(), actor).not.toMatch(DENIED);
        }
    });
});
