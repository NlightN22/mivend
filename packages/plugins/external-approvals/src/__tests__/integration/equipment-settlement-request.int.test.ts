import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { Contract, Counterparty } from '@mivend/plugin-counterparty';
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

import { EquipmentSettlementPlannerService } from '../../equipment-settlement/equipment-settlement-planner.service';
import { EquipmentSettlementResultHandler } from '../../equipment-settlement/equipment-settlement-result.handler';
import { EquipmentSettlementWithdrawService } from '../../equipment-settlement/equipment-settlement-withdraw.service';
import { EquipmentSettlementFailureService } from '../../equipment-settlement/equipment-settlement-failure.service';
import { NonFulfilmentSenderService } from '../../commitment-non-fulfilment/non-fulfilment-sender.service';
import { NonFulfilmentResultHandler } from '../../commitment-non-fulfilment/non-fulfilment-result.handler';
import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalCommitmentNonFulfilmentRequest } from '../../entities/external-commitment-non-fulfilment-request.entity';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import { approvalEvent } from '../fixtures/approval-event';

// Real Postgres: one request per pending act, and the answer reaches the settlement once however often it is delivered.
const { schema, extra } = testSchemaOptions('external_equipment_settlement');
const ctx = testRequestContext;
const APPROVAL = '0b0e6c2a-9a6e-4d57-8f0e-3d3f6a6f9b11';
const ENTITIES = [
    Contract,
    Counterparty,
    Partner,
    PartnerCounterparty,
    ExternalCommitmentNonFulfilmentRequest,
    ExternalApprovalResult,
];
const applyResult = vi.fn();
const assertWithdrawable = vi.fn();
let db: DataSource;
let planner: EquipmentSettlementPlannerService;
let results: EquipmentSettlementResultHandler;
let withdrawal: EquipmentSettlementWithdrawService;
let actUuid: string;
let sender: NonFulfilmentSenderService;
const createApproval = vi.fn();

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_commitment_non_fulfilment_request ORDER BY id`);

const details = (over: Record<string, unknown> = {}): string =>
    JSON.stringify({
        annexNumber: '1000000007',
        currency: 'RUB',
        amountMinor: '900000',
        equipment: {
            valueMinor: '1250050',
            writtenOffMinor: '350050',
            remainingMinor: '900000',
            termEnd: '2030-01-09',
        },
        carryOverCount: 1,
        carryOver: { number: '1000000099' },
        ...over,
    });

async function addAct(state = 'pending', outcome = 'carry_over'): Promise<string> {
    const uuid = randomUUID();
    await db.query(
        `INSERT INTO contract_document (uuid, "contractId", number, "actOutcome", "actState", "actDetails", "issuedAt")
         VALUES ($1, 1, '1000000042', $2, $3, $4, now())`,
        [uuid, outcome, state, details()],
    );
    return uuid;
}

const answer = (outcome: 'approved' | 'rejected', eventId = randomUUID()): string =>
    JSON.stringify(
        approvalEvent({
            eventId,
            eventType: 'approval.completed',
            entityId: actUuid,
            entityVersion: 1,
            causationId: undefined,
            payload: { approvalId: APPROVAL, outcome },
        }),
    );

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
        `partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
        `staff_position (id serial primary key, "administratorId" varchar)`,
        `partner_territory_member (id serial primary key, "partnerId" int, "territoryId" int, kind varchar, "channelId" int, "validFrom" date, "validTo" date)`,
        `territory (id serial primary key, "headAdministratorId" varchar)`,
        `territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
        `contract_document (id serial primary key, uuid uuid, "contractId" int, number varchar, "actOutcome" varchar, "returnedEquipment" text, "actState" varchar, "actDetails" jsonb, "issuedAt" timestamp)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    const connection = createTestConnection(db);
    planner = new EquipmentSettlementPlannerService(
        connection,
        { create: async () => ctx } as never,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    results = new EquipmentSettlementResultHandler(connection, { applyResult } as never);
    sender = new NonFulfilmentSenderService(
        connection,
        { createApproval } as never,
        { create: async () => ctx } as never,
        { freeze: async () => 0 } as never,
        new EquipmentSettlementFailureService({ applyResult } as never),
    );
    withdrawal = new EquipmentSettlementWithdrawService(connection, {
        applyResult,
        assertWithdrawable,
    } as never);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    applyResult.mockReset();
    applyResult.mockResolvedValue({ kind: 'settled' });
    assertWithdrawable.mockReset();
    createApproval.mockReset();
    await db.query(
        `TRUNCATE external_commitment_non_fulfilment_request, external_approval_result, contract_document, contract, partner_counterparty, partner, counterparty, administrator RESTART IDENTITY CASCADE`,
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
    } as never);
    actUuid = await addAct();
});

describe('equipment settlement request', () => {
    it('files one valid request keyed by the act, however often the planner runs', async () => {
        await planner.planAll();
        await planner.planAll();
        const all = await rows();
        expect(all).toHaveLength(1);
        expect(all[0].documentUuid).toBe(actUuid);
        const body = all[0].requestBody as Record<string, Record<string, unknown>>;
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body).toMatchObject({
            approvalType: 'equipment.settlement',
            documentNumber: '1000000042',
            participants: { manager: { id: 'manager-1' } },
        });
        expect(body.equipmentSettlement).toMatchObject({
            carryOverCount: 1,
            nextAnnexNumber: '1000000099',
            partner: { number: '9000001' },
        });
    });

    it('files nothing for an approved, voided or other act', async () => {
        await db.query(`UPDATE contract_document SET "actState" = 'approved'`);
        await addAct('voided');
        await planner.planAll();
        expect(await rows()).toHaveLength(0);
    });

    it('files nothing when a field cannot be filled truthfully', async () => {
        await db.query(
            `UPDATE contract_document SET "actDetails" = "actDetails" || '{"currency":""}'`,
        );
        await planner.planAll();
        expect(await rows()).toHaveLength(0);
    });
});

describe('equipment settlement answer', () => {
    beforeEach(async () => {
        await planner.planAll();
        await db.query(
            `UPDATE external_commitment_non_fulfilment_request SET status = 'accepted', "approvalId" = $1`,
            [APPROVAL],
        );
    });

    it('applies an approval once; a redelivery and eight concurrent deliveries change nothing more', async () => {
        const message = answer('approved', '11111111-1111-4111-8111-111111111111');
        expect(await results.tryHandle(ctx, message)).toBe('applied');
        expect(await results.tryHandle(ctx, message)).toBe('duplicate');
        const concurrent = await Promise.all(
            Array.from({ length: 8 }, () => results.tryHandle(ctx, answer('approved'))),
        );
        expect(concurrent.filter(r => r === 'applied')).toHaveLength(0);
        expect(applyResult).toHaveBeenCalledTimes(1);
        expect(applyResult).toHaveBeenCalledWith(expect.anything(), actUuid, 'approved');
        expect((await rows())[0]).toMatchObject({ status: 'completed', outcome: 'approved' });
    });

    it('applies a rejection as a rejection', async () => {
        expect(await results.tryHandle(ctx, answer('rejected'))).toBe('applied');
        expect(applyResult).toHaveBeenCalledWith(expect.anything(), actUuid, 'rejected');
    });

    it('applies a cancellation as a cancellation', async () => {
        const message = JSON.stringify(
            approvalEvent({
                eventType: 'approval.cancelled',
                entityId: actUuid,
                entityVersion: 1,
                payload: { approvalId: APPROVAL, outcome: 'cancelled' },
            }),
        );
        expect(await results.tryHandle(ctx, message)).toBe('applied');
        expect(applyResult).toHaveBeenCalledWith(expect.anything(), actUuid, 'cancelled');
    });

    it('leaves an answer of another kind of request to its own handler', async () => {
        await db.query(
            `UPDATE external_commitment_non_fulfilment_request SET "requestBody" = jsonb_set("requestBody", '{approvalType}', '"commitment.non-fulfilment"')`,
        );
        expect(await results.tryHandle(ctx, answer('approved'))).toBeNull();
        const other = new NonFulfilmentResultHandler(createTestConnection(db), {} as never);
        await db.query(
            `UPDATE external_commitment_non_fulfilment_request SET "requestBody" = jsonb_set("requestBody", '{approvalType}', '"equipment.settlement"')`,
        );
        expect(await other.tryHandle(ctx, answer('approved'))).toBeNull();
    });
});

describe('equipment settlement withdrawal', () => {
    beforeEach(() => planner.planAll());

    it('cancels the act and ends a request that was not sent yet', async () => {
        applyResult.mockResolvedValue({ kind: 'cancelled' });
        expect(await withdrawal.withdraw(ctx, actUuid)).toBe(true);
        expect(applyResult).toHaveBeenCalledWith(expect.anything(), actUuid, 'cancelled');
        expect((await rows())[0]).toMatchObject({ status: 'completed', outcome: 'cancelled' });
    });

    it.each(['sent', 'accepted'])(
        'refuses with actAlreadySent once the request is %s',
        async status => {
            await db.query(`UPDATE external_commitment_non_fulfilment_request SET status = $1`, [
                status,
            ]);
            await expect(withdrawal.withdraw(ctx, actUuid)).rejects.toThrow(/already sent/);
            expect(applyResult).not.toHaveBeenCalled();
        },
    );

    it('cancels an act that has no request row yet', async () => {
        await db.query('DELETE FROM external_commitment_non_fulfilment_request');
        applyResult.mockResolvedValue({ kind: 'cancelled' });
        expect(await withdrawal.withdraw(ctx, actUuid)).toBe(true);
    });

    it('refuses when the act is not pending any more', async () => {
        applyResult.mockResolvedValue({ kind: 'ignored', reason: 'The act is already voided' });
        await expect(withdrawal.withdraw(ctx, actUuid)).rejects.toThrow(/not waiting/);
    });
});

describe('equipment settlement sender outcomes', () => {
    beforeEach(() => planner.planAll());

    const send = async (): Promise<Record<string, unknown>> => {
        await sender.processDue();
        return (await rows())[0];
    };

    it('cancels the act when Work refuses the body (terminal 4xx), keeping the reason on the request', async () => {
        createApproval.mockResolvedValue({ status: 400, body: { message: 'bad body' } });
        applyResult.mockResolvedValue({ kind: 'cancelled' });
        expect(await send()).toMatchObject({ status: 'failed', httpStatus: 400 });
        expect((await rows())[0].lastError).toMatch(/bad body/);
        expect(applyResult).toHaveBeenCalledTimes(1);
        expect(applyResult).toHaveBeenCalledWith(expect.anything(), actUuid, 'cancelled');
    });

    it.each([422, 503, null])(
        'withdraw of a failed row (http %s) cancels the act, keeps the row, and a late approval settles nothing',
        async http => {
            await db.query(
                `UPDATE external_commitment_non_fulfilment_request SET status = 'failed', "httpStatus" = $1, "approvalId" = $2`,
                [http, APPROVAL],
            );
            applyResult.mockResolvedValue({ kind: 'cancelled' });
            expect(await withdrawal.withdraw(ctx, actUuid)).toBe(true);
            expect(applyResult).toHaveBeenCalledWith(expect.anything(), actUuid, 'cancelled');
            expect((await rows())[0]).toMatchObject({ status: 'failed' });
            applyResult.mockResolvedValue({
                kind: 'ignored',
                reason: 'The act is already cancelled',
            });
            expect(await results.tryHandle(ctx, answer('approved'))).toBe('stale');
            expect(applyResult).toHaveBeenLastCalledWith(expect.anything(), actUuid, 'approved');
            const [stored] = await db.query(`SELECT status FROM external_approval_result`);
            expect(stored.status).toBe('stale');
        },
    );

    it('refuses a sent or accepted request', async () => {
        await db.query(`UPDATE external_commitment_non_fulfilment_request SET status = 'accepted'`);
        await expect(withdrawal.withdraw(ctx, actUuid)).rejects.toThrow(/already sent/);
    });

    it('never completes the act as approved on a not-required answer: the request fails visibly and the act stays', async () => {
        createApproval.mockResolvedValue({ status: 201, body: { state: 'not-required' } });
        const row = await send();
        expect(row).toMatchObject({ status: 'failed', httpStatus: 200 });
        expect(row.lastError).toMatch(/not-required/);
        expect(row.outcome).toBeNull();
        expect(applyResult).not.toHaveBeenCalled();
        applyResult.mockResolvedValue({ kind: 'cancelled' });
        expect(await withdrawal.withdraw(ctx, actUuid)).toBe(true);
    });
});
