import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { CommitmentDecisionService } from '../../commitment-decision.service';

// Real Postgres: the decision is recorded once under the commitment lock, however many writers race.
const { schema, extra } = testSchemaOptions('commitment_decision');
const ctx = testRequestContext;
let db: DataSource;
let visible: boolean;
let service: CommitmentDecisionService;

const fact = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM contract_commitment_fact WHERE "commitmentId" = 1`);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE contract_commitment (id serial primary key, "contractId" int)`);
    await db.query(
        `CREATE TABLE contract_commitment_fact (id serial primary key, "commitmentId" int unique, unreachable boolean default false,
            "decisionResolution" varchar, "decisionReason" text, "decidedAt" timestamp, "decidedByUserId" int, "updatedAt" timestamp default now())`,
    );
    service = new CommitmentDecisionService(createTestConnection(db), {
        findVisible: async () => (visible ? {} : null),
    } as never);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    visible = true;
    await db.query(`TRUNCATE contract_commitment, contract_commitment_fact RESTART IDENTITY`);
    await db.query(`INSERT INTO contract_commitment ("contractId") VALUES (1)`);
    await db.query(
        `INSERT INTO contract_commitment_fact ("commitmentId", unreachable) VALUES (1, true)`,
    );
});

describe('commitment decision', () => {
    it('records the decision and repeats the same one idempotently', async () => {
        const first = await service.decide(ctx, '1', 'kept', ' client pays upfront ');
        const again = await service.decide(ctx, '1', 'kept', 'client pays upfront');
        expect(again).toEqual(first);
        expect((await fact())[0]).toMatchObject({
            decisionResolution: 'kept',
            decisionReason: 'client pays upfront',
        });
    });

    it('refuses another decision once one is recorded; the first stands', async () => {
        await service.decide(ctx, '1', 'terminated', null);
        await expect(service.decide(ctx, '1', 'limits-zeroed', null)).rejects.toMatchObject({
            code: 'COMMITMENT_DECISION_ALREADY_DECIDED',
        });
        expect((await fact())[0]).toMatchObject({ decisionResolution: 'terminated' });
    });

    it('refuses a commitment that is not unreachable, one without a fact and an invisible one', async () => {
        await db.query(`UPDATE contract_commitment_fact SET unreachable = false`);
        await expect(service.decide(ctx, '1', 'terminated', null)).rejects.toMatchObject({
            code: 'COMMITMENT_DECISION_NOT_UNREACHABLE',
        });
        await db.query(`INSERT INTO contract_commitment ("contractId") VALUES (1)`);
        await expect(service.decide(ctx, '2', 'terminated', null)).rejects.toMatchObject({
            code: 'COMMITMENT_DECISION_NOT_UNREACHABLE',
        });
        visible = false;
        await expect(service.decide(ctx, '1', 'terminated', null)).rejects.toMatchObject({
            code: 'COMMITMENT_DECISION_NOT_FOUND',
        });
        await expect(
            service.decide(ctx, '99999999999999999999', 'kept', 'x'),
        ).rejects.toMatchObject({
            code: 'COMMITMENT_DECISION_NOT_FOUND',
        });
    });

    it('concurrent writers with different decisions: exactly one is recorded, the others refused', async () => {
        const results = await Promise.allSettled([
            service.decide(ctx, '1', 'limits-zeroed', null),
            service.decide(ctx, '1', 'terminated', null),
            service.decide(ctx, '1', 'kept', 'reason'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const [row] = await fact();
        const winner = results.findIndex(r => r.status === 'fulfilled');
        expect(row.decisionResolution).toBe(['limits-zeroed', 'terminated', 'kept'][winner]);
    });

    it('concurrent identical decisions all succeed with one stored decision', async () => {
        const results = await Promise.all(
            Array.from({ length: 4 }, () => service.decide(ctx, '1', 'terminated', null)),
        );
        expect(new Set(results.map(r => String(r.decidedAt))).size).toBe(1);
    });
});
