import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    Contract,
    ContractCommitment,
    ContractCommitmentConsumptionService,
    Counterparty,
    type ContractConsumptionPort,
} from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { NonFulfilmentFactsService } from '../../commitment-non-fulfilment/non-fulfilment-facts.service';
import { NonFulfilmentPlannerService } from '../../commitment-non-fulfilment/non-fulfilment-planner.service';
import { NonFulfilmentResultHandler } from '../../commitment-non-fulfilment/non-fulfilment-result.handler';
import { NonFulfilmentSenderService } from '../../commitment-non-fulfilment/non-fulfilment-sender.service';
import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalCommitmentNonFulfilmentRequest } from '../../entities/external-commitment-non-fulfilment-request.entity';
import { approvalEvent } from '../fixtures/approval-event';

// Real Postgres: one request per commitment and period (run twice, run at once), retry without a duplicate, the recorded decision.
const { schema, extra } = testSchemaOptions('external_non_fulfilment');
const ctx = testRequestContext;
const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const APPROVAL = '0b0e6c2a-9a6e-4d57-8f0e-3d3f6a6f9b11';
const AFTER_DEADLINE = new Date('2027-01-02T05:30:00Z');
const ENTITIES = [
    Contract,
    ContractCommitment,
    Counterparty,
    Partner,
    PartnerCounterparty,
    ExternalCommitmentNonFulfilmentRequest,
    ExternalApprovalResult,
];
const createApproval = vi.fn();
const fetchConsumption = vi.fn();
let db: DataSource;
let planner: NonFulfilmentPlannerService;
let sender: NonFulfilmentSenderService;
let results: NonFulfilmentResultHandler;
const freezes = { freeze: vi.fn(), restore: vi.fn(), end: vi.fn() };

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_commitment_non_fulfilment_request ORDER BY id`);

const cutoff = (consumed: number, cutoffDate = '2026-12-31'): Promise<unknown> =>
    db.query(
        `INSERT INTO contract_commitment_cutoff ("commitmentId", month, "cutoffDate", consumed) VALUES (1, '2026-12-01', $1, $2)`,
        [cutoffDate, consumed],
    );

const consumed = (amount: number, requests: Array<{ key: string }>): Map<string, unknown[]> =>
    new Map(
        requests.map(r => [r.key, [{ currency: 'RUB', quantity: '0', amount: String(amount) }]]),
    );

const answer = (over: Record<string, unknown> = {}): string => {
    return JSON.stringify(
        approvalEvent({
            entityId: UUID,
            entityVersion: 1,
            payload: { approvalId: APPROVAL },
            ...over,
        }),
    );
};

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
    });
    await db.initialize();
    await db.query('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public');
    await db.synchronize();
    for (const table of [
        `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
        `contract_commitment_cutoff (id serial primary key, "commitmentId" int, month date, "cutoffDate" date, consumed numeric)`,
        `partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
        `staff_position (id serial primary key, "administratorId" varchar)`,
        `partner_territory_member (id serial primary key, "partnerId" int, "territoryId" int, kind varchar, "channelId" int, "validFrom" date, "validTo" date)`,
        `territory (id serial primary key, "headAdministratorId" varchar)`,
        `territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    const connection = createTestConnection(db);
    const requestContextService = { create: async () => ctx } as never;
    planner = new NonFulfilmentPlannerService(
        connection,
        new NonFulfilmentFactsService(connection),
        new ContractCommitmentConsumptionService({
            fetch: fetchConsumption,
        } as unknown as ContractConsumptionPort),
        requestContextService,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    sender = new NonFulfilmentSenderService(
        connection,
        { createApproval } as unknown as ApprovalsClient,
        requestContextService,
        freezes as never,
        { onFailed: async () => 'kept' } as never,
    );
    results = new NonFulfilmentResultHandler(connection, freezes as never);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createApproval.mockReset();
    fetchConsumption.mockReset();
    fetchConsumption.mockImplementation(async (_ctx, requests) => consumed(400, requests));
    createApproval.mockResolvedValue({
        status: 201,
        body: { approvalId: APPROVAL, state: 'in-progress' },
    });
    await db.query(
        `TRUNCATE external_commitment_non_fulfilment_request, external_approval_result, contract_commitment, contract, partner_counterparty, partner, counterparty, administrator, contract_commitment_cutoff, partner_owner_assignment, staff_position RESTART IDENTITY CASCADE`,
    );
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('manager-1')`);
    await db.getRepository(Counterparty).save({
        erpId: 'cp-1',
        legalName: 'Customer 123 LLC',
        shortName: 'Customer 123',
        assignedManagerId: '1',
    });
    await db
        .getRepository(Partner)
        .save({ uuid: randomUUID(), number: '9000001', name: 'Partner A' } as never);
    await db
        .getRepository(PartnerCounterparty)
        .insert({ partnerId: 1, counterpartyId: 1, validFrom: '2026-01-01' });
    await db.getRepository(Contract).save({
        uuid: randomUUID(),
        number: '3',
        erpId: 'ct-1',
        counterpartyId: '1',
        currency: 'RUB',
        organizationId: 'org-1',
        priceTypeId: 'pt-1',
        contractKind: 'customer',
        contractType: 'sale',
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
    } as never);
    await db.getRepository(ContractCommitment).save({
        uuid: UUID,
        number: '700',
        contractId: 1,
        kind: 'amount',
        target: '1000',
        scope: 'all',
        mode: 'total',
    } as never);
    await cutoff(400);
});

describe('commitment non-fulfilment request', () => {
    it('files nothing when the full period recomputed reaches the target despite a stale final-day row', async () => {
        fetchConsumption.mockImplementation(async (_ctx, requests) => consumed(1000, requests));
        await planner.planAll(AFTER_DEADLINE);
        expect(await rows()).toHaveLength(0);
        expect(fetchConsumption.mock.calls[0][1][0]).toMatchObject({
            from: '2026-01-01',
            to: '2026-12-31',
        });
    });

    it('files once with the recomputed figure when the full period is still below the target', async () => {
        fetchConsumption.mockImplementation(async (_ctx, requests) => consumed(900, requests));
        await planner.planAll(AFTER_DEADLINE);
        await planner.planAll(AFTER_DEADLINE);
        const all = await rows();
        expect(all).toHaveLength(1);
        const body = all[0].requestBody as {
            commitmentNonFulfilment: { results: Array<{ actual: number }> };
        };
        expect(body.commitmentNonFulfilment.results[0].actual).toBe(90000);
    });

    it('files nothing while the consumption source cannot answer, then files', async () => {
        fetchConsumption.mockRejectedValueOnce(new Error('source down'));
        await expect(planner.planAll(AFTER_DEADLINE)).rejects.toThrow();
        expect(await rows()).toHaveLength(0);
        await planner.planAll(AFTER_DEADLINE);
        expect(await rows()).toHaveLength(1);
    });

    it('queues one request for an unfulfilled commitment however often the planner runs', async () => {
        await planner.planAll(AFTER_DEADLINE);
        await planner.planAll(AFTER_DEADLINE);
        const [row, ...rest] = await rows();
        expect(rest).toEqual([]);
        expect(row).toMatchObject({
            documentUuid: UUID,
            documentVersion: 1,
            status: 'queued',
        });
        expect(row.requestBody).toMatchObject({
            approvalType: 'commitment.non-fulfilment',
            documentNumber: '700',
            initiator: { system: 'erp', id: 'manager-1' },
            commitmentNonFulfilment: { partnerName: 'Partner A' },
        });
    });

    it('names the counterparty manager as participant and initiator', async () => {
        await planner.planAll(AFTER_DEADLINE);
        expect((await rows())[0].requestBody).toMatchObject({
            initiator: { system: 'erp', id: 'manager-1' },
            participants: { manager: { system: 'erp', id: 'manager-1' } },
        });
    });

    it('files with the partner owner as initiator and no participant when the counterparty has no manager', async () => {
        await db.query(`UPDATE counterparty SET "assignedManagerId" = NULL, "managerErpId" = NULL`);
        await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('owner-1')`);
        await db.query(`INSERT INTO staff_position ("administratorId") VALUES ('2')`);
        await db.query(
            `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES (1, 1, '2026-01-01')`,
        );
        await planner.planAll(AFTER_DEADLINE);
        const [row] = await rows();
        expect(row.requestBody).toMatchObject({ initiator: { system: 'erp', id: 'owner-1' } });
        expect(row.requestBody).not.toHaveProperty('participants');
    });

    it('files nothing when neither a manager nor a partner owner exists', async () => {
        await db.query(`UPDATE counterparty SET "assignedManagerId" = NULL, "managerErpId" = NULL`);
        await planner.planAll(AFTER_DEADLINE);
        expect(await rows()).toHaveLength(0);
    });

    it('two planners at once leave one row', async () => {
        await Promise.all([planner.planAll(AFTER_DEADLINE), planner.planAll(AFTER_DEADLINE)]);
        expect(await rows()).toHaveLength(1);
    });

    it('files nothing before the deadline, for a fulfilled, closed or long past commitment', async () => {
        await planner.planAll(new Date('2026-12-31T05:30:00Z'));
        await planner.planAll(new Date('2027-02-15T05:30:00Z'));
        expect(await rows()).toHaveLength(0);
        await db.query(`UPDATE contract_commitment_cutoff SET consumed = 1000`);
        await planner.planAll(AFTER_DEADLINE);
        expect(await rows()).toHaveLength(0);
        await db.query(`UPDATE contract_commitment_cutoff SET consumed = 10`);
        await db.query(`UPDATE contract_commitment SET "closedOn" = '2026-11-01'`);
        await planner.planAll(AFTER_DEADLINE);
        expect(await rows()).toHaveLength(0);
    });

    it('files nothing when the last judgement of the period is missing', async () => {
        await db.query(`UPDATE contract_commitment_cutoff SET "cutoffDate" = '2026-12-20'`);
        await planner.planAll(AFTER_DEADLINE);
        expect(await rows()).toHaveLength(0);
    });

    it('publishes once: a second planner and sender pass has no external effect', async () => {
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        expect(createApproval).toHaveBeenCalledTimes(1);
        const [row] = await rows();
        expect(createApproval.mock.calls[0][1]).toBe(row.idempotencyKey);
        expect(row).toMatchObject({ status: 'accepted', approvalId: APPROVAL });
        expect(row.freezeState).toBeNull();
    });

    it('records frozen only when the freeze changed something', async () => {
        freezes.freeze.mockResolvedValueOnce(2);
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        expect((await rows())[0].freezeState).toBe('frozen');
    });

    it('two senders at once publish the claimed row once', async () => {
        await planner.planAll(AFTER_DEADLINE);
        await Promise.all([sender.processDue(), sender.processDue()]);
        expect(createApproval).toHaveBeenCalledTimes(1);
    });

    it('retries with the same key when Work is down and never files a second request', async () => {
        createApproval.mockRejectedValueOnce(new Error('network'));
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        const [first] = await rows();
        expect(first).toMatchObject({ status: 'queued', retryCount: 1 });
        await db.query(
            `UPDATE external_commitment_non_fulfilment_request SET "nextRetryAt" = now() - interval '1 minute'`,
        );
        await sender.processDue();
        await planner.planAll(AFTER_DEADLINE);
        expect(createApproval).toHaveBeenCalledTimes(2);
        expect(createApproval.mock.calls[1][1]).toBe(first.idempotencyKey);
        const all = await rows();
        expect(all).toHaveLength(1);
        expect(all[0]).toMatchObject({ status: 'accepted', retryCount: 1 });
    });

    it('marks a body Work refuses as failed and does not file it again', async () => {
        createApproval.mockResolvedValue({ status: 400, body: { detail: 'bad field' } });
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        expect(createApproval).toHaveBeenCalledTimes(1);
        expect((await rows())[0]).toMatchObject({ status: 'failed', httpStatus: 400 });
    });

    it('records the decision on the request and nothing else, once', async () => {
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        const [row] = await rows();
        const message = answer({
            causationId: row.idempotencyKey,
            payload: {
                approvalId: APPROVAL,
                outcome: 'rejected',
                decisions: [
                    {
                        step: 's1',
                        userId: 'u1',
                        action: 'reject',
                        decidedAt: '2026-01-02T10:00:00Z',
                        comment: 'keep the discount',
                    },
                ],
            },
        });
        expect(await results.tryHandle(ctx, message)).toBe('applied');
        expect((await rows())[0]).toMatchObject({
            status: 'completed',
            outcome: 'rejected',
            decisionComment: 'keep the discount',
        });
        expect(await results.tryHandle(ctx, message)).toBe('duplicate');
        const again = answer({ causationId: row.idempotencyKey });
        expect(await results.tryHandle(ctx, again)).toBe('rejected');
        expect((await rows())[0]).toMatchObject({ outcome: 'rejected' });
        const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM contract_commitment_cutoff`);
        expect(n).toBe(1);
    });

    it('stores an answer for another version as stale and leaves the request open', async () => {
        await planner.planAll(AFTER_DEADLINE);
        await sender.processDue();
        const [row] = await rows();
        const outcome = await results.tryHandle(
            ctx,
            answer({ entityVersion: 2, causationId: row.idempotencyKey }),
        );
        expect(outcome).toBe('stale');
        expect((await rows())[0]).toMatchObject({ status: 'accepted', outcome: null });
    });

    it('leaves a message of another kind to the next handler', async () => {
        await planner.planAll(AFTER_DEADLINE);
        const foreign = JSON.stringify(
            approvalEvent({
                entityId: randomUUID(),
                causationId: randomUUID(),
                payload: { approvalId: randomUUID() },
            }),
        );
        expect(await results.tryHandle(ctx, foreign)).toBeNull();
    });
});
