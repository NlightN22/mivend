import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import {
    ContractCommitmentConsumptionService,
    ContractConsumptionPort,
    ContractConsumptionUnavailableError,
    type ConsumptionFigure,
    type ConsumptionRequest,
} from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CommitmentFactStore } from '../../commitment-fact.store';
import { CommitmentFiguresService } from '../../commitment-figures.service';
import { CommitmentRecipientsService } from '../../commitment-recipients.service';
import { CommitmentShortfallService } from '../../commitment-shortfall.service';

// Real Postgres: judgement, recipients, repeat interval and parallel runs. Analytics and the notification store are the doubles.
const { schema, extra } = testSchemaOptions('commitment_shortfall');
const ctx = {} as never;
const at = (month: number, day: number): Date => new Date(2026, month - 1, day, 12);
const MARCH_20 = at(3, 20);

let db: DataSource;
let service: CommitmentShortfallService;
let store: CommitmentFactStore;
let sent: Array<Record<string, string>>;
let consumed: Record<string, number>;
let tail: Record<string, number>;
let weighed: Record<string, number>;
let snapshot: Date | null;
let analyticsDown: boolean;
let senderFails: boolean;

const TABLES = [
    `contract_commitment (id serial primary key, uuid uuid default gen_random_uuid(), number varchar, "contractId" int,
        kind varchar default 'volume', scope varchar default 'contract', "brandManufacturerId" varchar, "productCategoryId" varchar,
        target numeric(18,3), mode varchar default 'target', "validFrom" date, "validTo" date, "isActive" boolean default true)`,
    `contract (id serial primary key, "counterpartyId" varchar, "erpId" varchar, "organizationId" varchar default 'org',
        currency varchar default 'RUB', "validFrom" date, "validTo" date, "isActive" boolean default true)`,
    `counterparty (id serial primary key, "erpId" varchar, "shortName" varchar, "assignedManagerId" varchar, "managerErpId" varchar, "isActive" boolean default true)`,
    `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
    `employee_manager ("erpId" varchar, "managerErpIds" varchar[], "isActive" boolean default true, "isDeleted" boolean default false)`,
    `"user" (id serial primary key, "deletedAt" timestamp)`,
    `customer (id serial primary key, "userId" int, "customFieldsCounterpartyid" varchar, "customFieldsPortalrole" varchar, "deletedAt" timestamp)`,
    `contract_commitment_fact (id serial primary key, uuid uuid, "commitmentId" int unique, state varchar, unreachable boolean default false,
        ratio numeric, consumed numeric, "planToDate" numeric, projected numeric, "paceRequired" numeric, "paceActual" numeric,
 "evaluatedAt" timestamp, "lastReminderAt" timestamp, "lastDecisionNoticeAt" timestamp, "lastForecastNoticeAt" timestamp, "forecastRatio" numeric, "decisionResolution" varchar, "leftOut" jsonb, "updatedAt" timestamp default now())`,
    `contract_commitment_cutoff (id serial primary key, uuid uuid, "commitmentId" int, month date, "cutoffDate" date, state varchar,
        ratio numeric, consumed numeric, "planToDate" numeric, projected numeric, "updatedAt" timestamp default now(),
        unique ("commitmentId", month))`,
];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    for (const table of TABLES) await db.query(`CREATE TABLE ${table}`);
    const connection = createTestConnection(db);
    const port = new ContractConsumptionPort();
    port.register({
        fetch: async (_c, requests: readonly ConsumptionRequest[]) => {
            if (analyticsDown) throw new ContractConsumptionUnavailableError('down');
            return new Map<string, ConsumptionFigure[]>(
                requests.map(r => {
                    const uuid = r.key.replace(':tail', '');
                    const value = (r.key.endsWith(':tail') ? tail : consumed)[uuid] ?? 0;
                    const figure = {
                        currency: 'RUB',
                        quantity: String(value),
                        amount: String(value),
                    };
                    if (r.measure !== 'weight') return [r.key, [figure]];
                    const leftOut = {
                        lines: 2,
                        unknownDocuments: 0,
                        amounts: [{ currency: 'RUB', amount: '50.00' }],
                    };
                    return [r.key, [{ ...figure, weightKg: String(weighed[uuid] ?? 0), leftOut }]];
                }),
            );
        },
        snapshotAt: async () => snapshot,
    });
    const sender = {
        send: async (_c: unknown, input: Record<string, string>) => {
            if (senderFails) throw new Error('sender down');
            sent.push(input);
            return {};
        },
    };
    store = new CommitmentFactStore(connection);
    service = new CommitmentShortfallService(
        connection,
        new CommitmentFiguresService(new ContractCommitmentConsumptionService(port), port),
        store,
        new CommitmentRecipientsService(connection, new ReportingHierarchyService(connection)),
        sender as never,
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    sent = [];
    consumed = {};
    tail = {};
    weighed = {};
    snapshot = null;
    analyticsDown = false;
    senderFails = false;
    await db.query(
        `TRUNCATE contract_commitment, contract, counterparty, administrator, employee_manager, "user", customer,
            contract_commitment_fact, contract_commitment_cutoff RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('m'), ('top')`);
    await db.query(`INSERT INTO employee_manager ("erpId", "managerErpIds") VALUES ('m', '{top}')`);
    await db.query(`INSERT INTO "user" DEFAULT VALUES`);
    await db.query(`INSERT INTO "user" DEFAULT VALUES`);
});

async function commitment(
    over: {
        counterparty?: Record<string, unknown>;
        contractActive?: boolean;
        from?: string;
        to?: string;
        active?: boolean;
        target?: number;
    } = {},
): Promise<string> {
    const [cp] = await db.query(
        `INSERT INTO counterparty ("erpId", "shortName", "assignedManagerId", "managerErpId")
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [
            over.counterparty?.erpId ?? `cp-erp-${Math.random()}`,
            'Client | One',
            over.counterparty && 'assignedManagerId' in over.counterparty
                ? over.counterparty.assignedManagerId
                : '1',
            'm',
        ],
    );
    const [c] = await db.query(
        `INSERT INTO contract ("counterpartyId", "erpId", "validFrom", "validTo", "isActive")
         VALUES ($1, $2, '2026-01-01', '2026-12-31', $3) RETURNING id`,
        [String(cp.id), `c-erp-${Math.random()}`, over.contractActive ?? true],
    );
    const [cc] = await db.query(
        `INSERT INTO contract_commitment (number, "contractId", target, "validFrom", "validTo", "isActive")
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, uuid`,
        [
            `CC-${c.id}`,
            c.id,
            over.target ?? 400,
            over.from ?? '2026-03-01',
            over.to ?? '2026-04-09',
            over.active ?? true,
        ],
    );
    await db.query(
        `INSERT INTO customer ("userId", "customFieldsCounterpartyid") VALUES (1, $1), (2, $1)`,
        [String(cp.id)],
    );
    return cc.uuid;
}

const fact = async (): Promise<Record<string, unknown>> =>
    (await db.query(`SELECT * FROM contract_commitment_fact`))[0];
const toManagers = (): Array<Record<string, string>> =>
    sent.filter(n => n.sourceType === 'contract-commitment-shortfall');
const toClients = (): Array<Record<string, string>> =>
    sent.filter(n => n.recipientType === 'customer');

describe('commitment shortfall worker', () => {
    it('stays silent for a commitment on plan and records the fact', async () => {
        consumed[await commitment()] = 200;
        await service.run(ctx, MARCH_20);
        expect(sent).toEqual([]);
        expect(await fact()).toMatchObject({ state: 'ON_TRACK', unreachable: false });
    });

    it('judges a weight commitment by kilograms and keeps what was left out', async () => {
        const uuid = await commitment();
        await db.query(`UPDATE contract_commitment SET kind = 'weight'`);
        consumed[uuid] = 1;
        weighed[uuid] = 200;
        await service.run(ctx, MARCH_20);
        expect(await fact()).toMatchObject({
            state: 'ON_TRACK',
            consumed: '200.000',
            leftOut: { lines: 2, unknownDocuments: 0, amounts: [{ amount: '50.000' }] },
        });
        delete weighed[uuid];
        await db.query(`UPDATE contract_commitment SET kind = 'volume'`);
        await service.run(ctx, MARCH_20);
        expect(await fact()).toMatchObject({ consumed: '1.000', leftOut: null });
    });

    it('does not judge inside the grace', async () => {
        await commitment();
        await service.run(ctx, at(3, 5));
        expect(sent).toEqual([]);
        expect(await fact()).toMatchObject({ state: 'GRACE', ratio: null });
    });

    it('tells only the manager below 0.7 and repeats after 14 days, not before', async () => {
        consumed[await commitment()] = 138;
        await service.run(ctx, MARCH_20);
        await service.run(ctx, MARCH_20);
        expect(await fact()).toMatchObject({ state: 'BEHIND', unreachable: false });
        await service.run(ctx, at(3, 25));
        expect(toManagers()).toHaveLength(1);
        expect(toManagers()[0]).toMatchObject({
            recipientId: '1',
            sourceType: 'contract-commitment-shortfall',
        });
        expect(toManagers()[0].message).toBe('CC-1|69|Client   One');
        expect(toClients()).toEqual([]);
        sent = [];
        await service.run(ctx, at(4, 4));
        expect(toManagers()).toHaveLength(1);
    });

    it('tells the client portal users too below 0.5, and no other counterparty', async () => {
        consumed[await commitment()] = 80;
        const other = await commitment({ target: 400 });
        consumed[other] = 200;
        await service.run(ctx, MARCH_20);
        expect(
            toManagers().filter(n => n.sourceType === 'contract-commitment-shortfall'),
        ).toHaveLength(1);
        expect(
            toClients()
                .map(n => n.recipientId)
                .sort(),
        ).toEqual(['1', '2']);
        expect(
            toClients().every(n => n.sourceType === 'contract-commitment-shortfall-client'),
        ).toBe(true);
        expect(sent.every(n => n.sourceId.startsWith('CC-1:'))).toBe(true);
    });

    it('keeps one cut-off per month with the last judgement of that month and never rewrites a past one', async () => {
        const uuid = await commitment();
        consumed[uuid] = 200;
        await service.run(ctx, at(3, 12));
        consumed[uuid] = 250;
        await service.run(ctx, at(3, 25));
        consumed[uuid] = 300;
        await service.run(ctx, at(4, 2));
        const rows = await db.query(
            `SELECT to_char(month, 'YYYY-MM-DD') AS month, to_char("cutoffDate", 'YYYY-MM-DD') AS day, state, consumed::float AS consumed
               FROM contract_commitment_cutoff ORDER BY month`,
        );
        expect(rows).toEqual([
            { month: '2026-03-01', day: '2026-03-25', state: 'ON_TRACK', consumed: 250 },
            { month: '2026-04-01', day: '2026-04-02', state: 'ON_TRACK', consumed: 300 },
        ]);
    });

    it('reads the latest 12 cut-offs of each commitment, oldest first, without mixing commitments', async () => {
        for (const id of [1, 2]) {
            for (let m = 1; m <= (id === 1 ? 14 : 2); m += 1) {
                const month = `${2025 + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12) + 1).padStart(2, '0')}-01`;
                await db.query(
                    `INSERT INTO contract_commitment_cutoff (uuid, "commitmentId", month, "cutoffDate", state, ratio, consumed, "planToDate", projected)
                     VALUES (gen_random_uuid(), $1, $2, $2, 'ON_TRACK', 1, 1, 1, 1)`,
                    [id, month],
                );
            }
        }
        const rows = await store.findCutoffs(ctx, [1, 2]);
        const first = rows.filter(r => r.commitmentId === 1);
        expect(first).toHaveLength(12);
        expect(first[0].month).toBe('2025-03-01');
        expect(first[11].month).toBe('2026-02-01');
        expect(rows.filter(r => r.commitmentId === 2)).toHaveLength(2);
        expect(await store.findCutoffs(ctx, [])).toEqual([]);
    });

    it('warns the manager and the portal users once in the last week when the forecast falls short, not before', async () => {
        const uuid = await commitment();
        consumed[uuid] = 150;
        const kinds = (): string[] => sent.map(n => n.sourceType).sort();
        await service.run(ctx, at(3, 20));
        expect(kinds().filter(k => k.includes('forecast'))).toEqual([]);
        await service.run(ctx, at(4, 5));
        const warned = sent.filter(n => n.sourceType.includes('forecast'));
        expect(warned.map(n => n.sourceType).sort()).toEqual([
            'contract-commitment-forecast',
            'contract-commitment-forecast-client',
            'contract-commitment-forecast-client',
        ]);
        expect(warned[0].message.split('|')[3]).toBe('2026-04-09');
        expect(Number((await fact()).forecastRatio)).toBeLessThan(1);
        const before = sent.length;
        await service.run(ctx, at(4, 8));
        expect(sent.filter(n => n.sourceType.includes('forecast'))).toHaveLength(3);
        expect(sent.length).toBeGreaterThanOrEqual(before);
    });

    it('does not warn when the forecast reaches the target, and does not stamp a failed delivery', async () => {
        const uuid = await commitment();
        consumed[uuid] = 395;
        await service.run(ctx, at(4, 5));
        expect(sent.filter(n => n.sourceType.includes('forecast'))).toEqual([]);
        consumed[uuid] = 150;
        senderFails = true;
        await expect(service.run(ctx, at(4, 5))).rejects.toThrow();
        senderFails = false;
        await service.run(ctx, at(4, 6));
        expect(sent.filter(n => n.sourceType.includes('forecast'))).toHaveLength(3);
    });

    it('sends the decision notice for an unreachable commitment once within the interval', async () => {
        consumed[await commitment()] = 80;
        await service.run(ctx, MARCH_20);
        await service.run(ctx, at(3, 21));
        const decisions = sent.filter(n => n.sourceType === 'contract-commitment-unreachable');
        expect(decisions).toHaveLength(1);
        expect(await fact()).toMatchObject({ unreachable: true });
    });

    it('stops the decision notice once the manager has recorded a decision', async () => {
        consumed[await commitment()] = 80;
        await service.run(ctx, MARCH_20);
        await db.query(`UPDATE contract_commitment_fact SET "decisionResolution" = 'kept'`);
        await service.run(ctx, at(4, 10));
        const decisions = sent.filter(n => n.sourceType === 'contract-commitment-unreachable');
        expect(decisions).toHaveLength(1);
    });

    it('falls up the reporting hierarchy when the counterparty has no manager', async () => {
        consumed[await commitment({ counterparty: { assignedManagerId: null } })] = 138;
        await service.run(ctx, MARCH_20);
        expect(toManagers().map(n => n.recipientId)).toEqual(['2']);
    });

    it('sends one reminder when two runs overlap', async () => {
        consumed[await commitment()] = 80;
        await Promise.all([service.run(ctx, MARCH_20), service.run(ctx, MARCH_20)]);
        expect(toManagers()).toHaveLength(1);
        expect(toClients()).toHaveLength(2);
    });

    it('does not stamp a reminder whose delivery failed, so the next run sends it', async () => {
        consumed[await commitment()] = 138;
        senderFails = true;
        await expect(service.run(ctx, MARCH_20)).rejects.toThrow('sender down');
        senderFails = false;
        await service.run(ctx, MARCH_20);
        expect(toManagers()).toHaveLength(1);
    });

    it('sends nothing and keeps the last figures when the snapshot is older than six hours', async () => {
        consumed[await commitment()] = 200;
        await service.run(ctx, MARCH_20);
        snapshot = new Date(MARCH_20.getTime() - 7 * 3_600_000);
        await service.run(ctx, at(3, 21));
        expect(sent).toEqual([]);
        expect(await fact()).toMatchObject({ state: 'STALE', consumed: '200.000' });
    });

    it('sends nothing and writes no zeros when analytics fails', async () => {
        await commitment();
        analyticsDown = true;
        await service.run(ctx, MARCH_20);
        expect(sent).toEqual([]);
        expect(await fact()).toMatchObject({ state: 'UNAVAILABLE', consumed: null, ratio: null });
    });

    it('skips terminated contracts, inactive commitments and periods that do not contain today', async () => {
        consumed[await commitment({ contractActive: false })] = 1;
        consumed[await commitment({ active: false })] = 1;
        consumed[await commitment({ from: '2026-04-01', to: '2026-05-01' })] = 1;
        consumed[await commitment({ from: '2026-02-01', to: '2026-03-19' })] = 1;
        await service.run(ctx, MARCH_20);
        expect(sent).toEqual([]);
        expect(await db.query(`SELECT 1 FROM contract_commitment_fact`)).toEqual([]);
    });
});
