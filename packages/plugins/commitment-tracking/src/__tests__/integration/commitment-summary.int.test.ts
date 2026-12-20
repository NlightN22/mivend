import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CommitmentShortfallSummaryService } from '../../commitment-shortfall-summary.service';

// Real Postgres: the per-counterparty roll-up in one aggregate; visibility is the counterparty service's double.
const { schema, extra } = testSchemaOptions('commitment_summary');
const ctx = {} as never;
const NOW = new Date(2026, 2, 20, 12);

let db: DataSource;
let service: CommitmentShortfallSummaryService;
let hidden: string[];
let askedFromScope: string[][];

const TABLES = [
    `contract_commitment (id serial primary key, "contractId" int, "validFrom" date, "validTo" date, "isActive" boolean default true)`,
    `contract (id serial primary key, "counterpartyId" varchar, "validFrom" date, "validTo" date, "isActive" boolean default true)`,
    `counterparty (id serial primary key, "isActive" boolean default true)`,
    `contract_commitment_fact (id serial primary key, "commitmentId" int unique, state varchar, "leftOut" jsonb, unreachable boolean default false,
        ratio numeric, "evaluatedAt" timestamp)`,
];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    for (const table of TABLES) await db.query(`CREATE TABLE ${table}`);
    const counterparties = {
        visibleIdsAmong: async (_ctx: unknown, ids: string[]) => {
            askedFromScope.push(ids);
            return ids.filter(id => !hidden.includes(id));
        },
    };
    service = new CommitmentShortfallSummaryService(
        createTestConnection(db),
        counterparties as never,
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    hidden = [];
    askedFromScope = [];
    await db.query(
        `TRUNCATE contract_commitment, contract, counterparty, contract_commitment_fact RESTART IDENTITY`,
    );
});

async function counterparty(): Promise<string> {
    const [row] = await db.query(`INSERT INTO counterparty DEFAULT VALUES RETURNING id`);
    return String(row.id);
}

async function contract(counterpartyId: string, active = true): Promise<number> {
    const [row] = await db.query(
        `INSERT INTO contract ("counterpartyId", "validFrom", "validTo", "isActive")
         VALUES ($1, '2026-01-01', '2026-12-31', $2) RETURNING id`,
        [counterpartyId, active],
    );
    return row.id;
}

interface Fact {
    state: string;
    ratio?: number | null;
    unreachable?: boolean;
    at?: string;
}

async function commitment(
    contractId: number,
    fact: Fact | null,
    over: { active?: boolean; from?: string; to?: string } = {},
): Promise<void> {
    const [row] = await db.query(
        `INSERT INTO contract_commitment ("contractId", "validFrom", "validTo", "isActive")
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [contractId, over.from ?? null, over.to ?? null, over.active ?? true],
    );
    if (!fact) return;
    await db.query(
        `INSERT INTO contract_commitment_fact ("commitmentId", state, unreachable, ratio, "evaluatedAt")
         VALUES ($1, $2, $3, $4, $5)`,
        [
            row.id,
            fact.state,
            fact.unreachable ?? false,
            fact.ratio ?? null,
            fact.at ?? '2026-03-20 05:30',
        ],
    );
}

describe('commitment shortfall summary', () => {
    it('rolls many counterparties up in one answer, each with its own worst state', async () => {
        const ids: string[] = [];
        for (let i = 0; i < 30; i++) ids.push(await counterparty());
        const a = await contract(ids[0]);
        await commitment(a, { state: 'ON_TRACK', ratio: 1.1 });
        await commitment(a, { state: 'CRITICAL', ratio: 0.3, unreachable: true });
        const b = await contract(ids[1]);
        await commitment(b, { state: 'ON_TRACK', ratio: 0.9 });
        await commitment(b, { state: 'GRACE' });

        const rows = await service.summarize(ctx, ids, NOW);

        expect(rows).toHaveLength(2);
        const byId = new Map(rows.map(row => [row.counterpartyId, row]));
        expect(byId.get(ids[0])).toMatchObject({
            worstState: 'CRITICAL',
            worstRatio: '0.3',
            counts: { onTrack: 1, critical: 1, unreachable: 1, behind: 0, unknown: 0, grace: 0 },
        });
        expect(byId.get(ids[1])).toMatchObject({
            worstState: 'ON_TRACK',
            worstRatio: '0.9',
            counts: { onTrack: 1, grace: 1 },
        });
    });

    it('rolls unavailable, stale and not-yet-judged up to UNKNOWN, never on track', async () => {
        const id = await counterparty();
        const c = await contract(id);
        await commitment(c, { state: 'ON_TRACK', ratio: 1 });
        await commitment(c, { state: 'UNAVAILABLE', ratio: 0.1, unreachable: true });
        await commitment(c, { state: 'STALE', ratio: 0.2 });
        await commitment(c, null);

        const [row] = await service.summarize(ctx, [id], NOW);

        expect(row.worstState).toBe('UNKNOWN');
        expect(row.counts).toMatchObject({ onTrack: 1, unknown: 3, unreachable: 0 });
        expect(row.worstRatio).toBe('1');
    });

    it('reports the oldest evaluation among the commitments', async () => {
        const id = await counterparty();
        const c = await contract(id);
        await commitment(c, { state: 'ON_TRACK', ratio: 1, at: '2026-03-20 05:30' });
        await commitment(c, { state: 'BEHIND', ratio: 0.6, at: '2026-03-18 05:30' });

        const [row] = await service.summarize(ctx, [id], NOW);

        expect(row.evaluatedAt).toEqual(new Date('2026-03-18T05:30:00'));
    });

    it('leaves out a counterparty the caller cannot see', async () => {
        const visible = await counterparty();
        const secret = await counterparty();
        for (const id of [visible, secret]) {
            await commitment(await contract(id), { state: 'BEHIND', ratio: 0.6 });
        }
        hidden = [secret];

        const rows = await service.summarize(ctx, [visible, secret], NOW);

        expect(rows.map(row => row.counterpartyId)).toEqual([visible]);
    });

    it('ignores terminated contracts, inactive commitments, inactive counterparties and other periods', async () => {
        const id = await counterparty();
        await commitment(await contract(id, false), { state: 'CRITICAL', ratio: 0.1 });
        const live = await contract(id);
        await commitment(live, { state: 'CRITICAL', ratio: 0.1 }, { active: false });
        await commitment(
            live,
            { state: 'CRITICAL', ratio: 0.1 },
            { from: '2025-01-01', to: '2025-12-31' },
        );
        await commitment(live, { state: 'ON_TRACK', ratio: 1 });
        const off = await counterparty();
        await db.query(`UPDATE counterparty SET "isActive" = false WHERE id = $1`, [off]);
        await commitment(await contract(off), { state: 'CRITICAL', ratio: 0.1 });

        const rows = await service.summarize(ctx, [id, off], NOW);

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            worstState: 'ON_TRACK',
            counts: { onTrack: 1, critical: 0 },
        });
    });

    it('omits a visible counterparty without a live commitment', async () => {
        const id = await counterparty();
        await contract(id);

        expect(await service.summarize(ctx, [id], NOW)).toEqual([]);
    });

    it('takes 200 ids and refuses 201 with QUERY_TOO_LARGE before reading anything', async () => {
        const ids = Array.from({ length: 200 }, (_, i) => String(i + 1));
        await expect(service.summarize(ctx, ids, NOW)).resolves.toEqual([]);

        const tooMany = [...ids, '201'];
        askedFromScope = [];
        await expect(service.summarize(ctx, tooMany, NOW)).rejects.toMatchObject({
            extensions: { code: 'QUERY_TOO_LARGE', ceiling: 200 },
        });
        expect(askedFromScope).toEqual([]);
    });
});
