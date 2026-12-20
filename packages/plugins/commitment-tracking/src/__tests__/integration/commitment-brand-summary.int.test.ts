import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CommitmentBrandSummaryService } from '../../commitment-brand-summary.service';

// Real Postgres: the per-brand read of one counterparty; visibility is the counterparty service's double.
const { schema, extra } = testSchemaOptions('commitment_brand_summary');
const ctx = {} as never;
const NOW = new Date(2026, 2, 20, 12);

let db: DataSource;
let service: CommitmentBrandSummaryService;
let hidden: string[];

const TABLES = [
    `contract_commitment (id serial primary key, "contractId" int, scope varchar, "brandManufacturerId" varchar,
        "productCategoryId" varchar, kind varchar, target numeric(18,3), "validFrom" date, "validTo" date,
        "isActive" boolean default true)`,
    `contract (id serial primary key, "counterpartyId" varchar, currency varchar, "validFrom" date, "validTo" date,
        "isActive" boolean default true)`,
    `counterparty (id serial primary key, "isActive" boolean default true)`,
    `manufacturer (id serial primary key, "externalId" varchar, name varchar)`,
    `contract_commitment_fact (id serial primary key, "commitmentId" int unique, state varchar, "leftOut" jsonb, unreachable boolean default false,
        ratio numeric, consumed numeric(18,3), "evaluatedAt" timestamp)`,
];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    for (const table of TABLES) await db.query(`CREATE TABLE ${table}`);
    const counterparties = {
        visibleIdsAmong: async (_ctx: unknown, ids: string[]) =>
            ids.filter(id => !hidden.includes(id)),
    };
    service = new CommitmentBrandSummaryService(createTestConnection(db), counterparties as never);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    hidden = [];
    await db.query(
        `TRUNCATE contract_commitment, contract, counterparty, manufacturer, contract_commitment_fact RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO manufacturer ("externalId", name) VALUES ('brand-a', 'Brand A')`);
});

async function counterparty(): Promise<string> {
    const [row] = await db.query(`INSERT INTO counterparty DEFAULT VALUES RETURNING id`);
    return String(row.id);
}

async function contract(counterpartyId: string, currency: string | null = 'RUB'): Promise<number> {
    const [row] = await db.query(
        `INSERT INTO contract ("counterpartyId", currency, "validFrom", "validTo")
         VALUES ($1, $2, '2026-01-01', '2026-12-31') RETURNING id`,
        [counterpartyId, currency],
    );
    return row.id;
}

async function commitment(
    contractId: number,
    brand: string | null,
    target: number,
    fact: { state: string; consumed: number; ratio: number } | null,
    active = true,
): Promise<void> {
    const [row] = await db.query(
        `INSERT INTO contract_commitment ("contractId", scope, "brandManufacturerId", kind, target, "isActive")
         VALUES ($1, $2, $3, 'amount', $4, $5) RETURNING id`,
        [contractId, brand ? 'brand' : 'contract', brand, target, active],
    );
    if (!fact) return;
    await db.query(
        `INSERT INTO contract_commitment_fact ("commitmentId", state, ratio, consumed, "evaluatedAt")
         VALUES ($1, $2, $3, $4, '2026-03-20 05:30')`,
        [row.id, fact.state, fact.ratio, fact.consumed],
    );
}

describe('counterparty brand commitments', () => {
    it('rolls the contracts of one counterparty up per brand and never mixes in another counterparty', async () => {
        const mine = await counterparty();
        const other = await counterparty();
        const c1 = await contract(mine);
        const c2 = await contract(mine);
        await commitment(c1, 'brand-a', 1000, { state: 'ON_TRACK', consumed: 600, ratio: 1 });
        await commitment(c2, 'brand-a', 500, { state: 'BEHIND', consumed: 100, ratio: 0.6 });
        await commitment(c1, null, 200, null);
        await commitment(await contract(other), 'brand-a', 9000, {
            state: 'CRITICAL',
            consumed: 1,
            ratio: 0.1,
        });

        const rows = await service.summarize(ctx, mine, NOW);

        expect(rows).toHaveLength(2);
        const brand = rows.find(r => r.scope === 'brand');
        expect(brand).toMatchObject({
            brandName: 'Brand A',
            target: '1500.000',
            consumed: '700.000',
            remaining: '800.000',
            worstState: 'BEHIND',
            commitments: 2,
        });
        expect(rows.find(r => r.scope === 'contract')).toMatchObject({
            worstState: 'UNKNOWN',
            remaining: '200.000',
        });
    });

    it('leaves out inactive commitments and keeps currencies apart', async () => {
        const id = await counterparty();
        await commitment(await contract(id), 'brand-a', 100, null, false);
        await commitment(await contract(id, 'RUB'), 'brand-a', 100, null);
        await commitment(await contract(id, 'EUR'), 'brand-a', 100, null);

        const rows = await service.summarize(ctx, id, NOW);

        expect(rows.map(r => r.currency).sort()).toEqual(['EUR', 'RUB']);
    });

    it('returns an empty currency for a contract that has none', async () => {
        const id = await counterparty();
        await commitment(await contract(id, null), 'brand-a', 100, null);

        const rows = await service.summarize(ctx, id, NOW);

        expect(rows.map(r => r.currency)).toEqual(['']);
    });

    it('gives nothing for a counterparty the caller cannot see', async () => {
        const id = await counterparty();
        await commitment(await contract(id), 'brand-a', 100, null);
        hidden = [id];

        expect(await service.summarize(ctx, id, NOW)).toEqual([]);
    });
});
