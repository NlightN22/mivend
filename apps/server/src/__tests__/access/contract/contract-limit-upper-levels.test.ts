import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { testDbConnection } from '../harness/test-database';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const PREVIEW = `query($i: ContractLimitChangeInput!) { contractLimitChangePreview(input: $i) { upperLevels { partner { blockedBy partnerId requiredAmount } } } }`;
const PARTNER_OF = `SELECT "partnerId" FROM partner_counterparty WHERE "counterpartyId" = $1 AND "validTo" IS NULL`;

type Step = { blockedBy: string | null; partnerId: string | null; requiredAmount: string | null };

describe('who can raise the partner limit behind a contract limit request', () => {
    let db: Client;
    let counterparty: string;
    let contractId: string;

    const setPartnerLimit = (value: string | null): Promise<unknown> =>
        db.query(`UPDATE partner SET "creditLimitAmount" = $2 WHERE id = (${PARTNER_OF})`, [
            counterparty,
            value,
        ]);

    async function stepFor(key: ActorKey): Promise<Step> {
        const r = await admin<{ contractLimitChangePreview: { upperLevels: { partner: Step } } }>(
            await staffToken(key),
            PREVIEW,
            {
                i: {
                    counterpartyId: counterparty,
                    lines: [{ contractId, requestedLimit: '2000' }],
                },
            },
        );
        expect(r.errors).toEqual([]);
        return r.data!.contractLimitChangePreview.upperLevels.partner;
    }

    beforeAll(async () => {
        counterparty = seed().counterparties['a-own'];
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            {
                i: {
                    counterpartyId: counterparty,
                    name: 'access-upper-levels-contract',
                    organizationId: 'access-org',
                    priceTypeId: PRICE_TYPES.a,
                    currency: 'RUB',
                    contractDate: '2026-01-10',
                    validFrom: '2026-01-10',
                    validTo: '2026-12-31',
                    paymentKind: 'bank',
                    contractType: 'type-access',
                    contractKind: 'kind-access',
                    settlementMode: 'by-orders',
                },
            },
        );
        contractId = made.data!.createContract.id;
        db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
        await db.connect();
        await db.query(`UPDATE contract SET "erpId" = $2 WHERE id = $1`, [
            contractId,
            `access-upper-${contractId}`,
        ]);
        await setPartnerLimit('1');
    });

    afterAll(async () => {
        await setPartnerLimit(null);
        await db.query(`UPDATE contract SET "erpId" = NULL WHERE id = $1`, [contractId]);
        await db.end();
    });

    it('gives the partner and its required figure to a caller who may see it', async () => {
        const director = await stepFor('director');
        expect(director.partnerId).not.toBeNull();
        expect(Number(director.requiredAmount)).toBeGreaterThanOrEqual(2000);
        expect(['NO_ERP_ID', null]).toContain(director.blockedBy);
    });

    it.each([
        ['manager-a', 'NO_RIGHT'],
        ['head-a', 'OUT_OF_SCOPE'],
    ] as const)('tells %s why not, without any partner figure', async (key, blockedBy) => {
        expect(await stepFor(key)).toEqual({ blockedBy, partnerId: null, requiredAmount: null });
    });
});
