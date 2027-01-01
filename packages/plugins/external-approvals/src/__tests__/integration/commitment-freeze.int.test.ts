import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { Contract, ContractCommitment, Counterparty } from '@mivend/plugin-counterparty';
import {
    DiscountGrant,
    DiscountRegistryEntry,
    DiscountRule,
    SpecialTermsFreezeService,
} from '@mivend/plugin-price-entry';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
    withAggregateLock,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { NonFulfilmentResultHandler } from '../../commitment-non-fulfilment/non-fulfilment-result.handler';
import { NonFulfilmentSenderService } from '../../commitment-non-fulfilment/non-fulfilment-sender.service';
import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalCommitmentNonFulfilmentRequest } from '../../entities/external-commitment-non-fulfilment-request.entity';
import { approvalEvent } from '../fixtures/approval-event';

// Real Postgres: filing freezes only the discount of the commitment, the answer restores or ends it, redelivery and races change nothing twice.
const { schema, extra } = testSchemaOptions('external_commitment_freeze');
const ctx = testRequestContext;
const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const APPROVAL = '0b0e6c2a-9a6e-4d57-8f0e-3d3f6a6f9b11';
const KEY = '7d1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ENTITIES = [
    Contract,
    ContractCommitment,
    Counterparty,
    DiscountRegistryEntry,
    DiscountRule,
    DiscountGrant,
    ExternalCommitmentNonFulfilmentRequest,
    ExternalApprovalResult,
];
const createApproval = vi.fn();
let db: DataSource;
let sender: NonFulfilmentSenderService;
let results: NonFulfilmentResultHandler;

const states = async (): Promise<Array<Record<string, unknown>>> =>
    db.query(
        `SELECT e.number, e."frozenAt" IS NOT NULL AS "entryFrozen", e."stoppedAt" IS NOT NULL AS stopped, e."stopReason",
                r."frozenAt" IS NOT NULL AS "ruleFrozen", r."validTo" < now() + interval '1 day' AS "ruleEnded",
                g."frozenAt" IS NOT NULL AS "grantFrozen", g."validTo" < now() + interval '1 day' AS "grantEnded"
           FROM discount_registry_entry e JOIN discount_rule r ON r.id = e."discountRuleId"::int
           JOIN discount_grant g ON g."discountRuleId" = r.id::text ORDER BY e.number`,
    );
const request = async (): Promise<Record<string, unknown>> =>
    (await db.query(`SELECT * FROM external_commitment_non_fulfilment_request`))[0];

const answer = (
    eventType: 'approval.completed' | 'approval.cancelled',
    outcome: 'approved' | 'rejected' | 'cancelled',
    payload: Record<string, unknown> = {},
): string =>
    JSON.stringify(
        approvalEvent({
            eventType,
            entityId: UUID,
            entityVersion: 1,
            causationId: KEY,
            payload: { approvalId: APPROVAL, outcome, ...payload },
        }),
    );

async function seedTerms(number: string, commitmentId: number): Promise<void> {
    const [rule] = await db.query(
        `INSERT INTO discount_rule ("erpId", "priceTypeCode", percent, "benefitType", "validFrom", "validTo")
         VALUES ($1, 'pt-1', 5, 'additional-discount', now() - interval '1 day', now() + interval '30 days') RETURNING id`,
        [`grant:${number}`],
    );
    const [request] = await db.query(`SELECT $1::int AS id`, [Number(number)]);
    await db.query(
        `INSERT INTO discount_registry_entry (uuid, number, "grantRequestId", "discountRuleId", "contractCommitmentId", status, title, "validFrom", "validTo", "priceTypeCode")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, 'materialized', 't', now() - interval '1 day', now() + interval '30 days', 'pt-1')`,
        [number, String(request.id), String(rule.id), commitmentId],
    );
    await db.query(
        `INSERT INTO discount_grant (uuid, number, "discountRuleId", "scopeType", "validTo", "sourceApprovalRequestId")
         VALUES (gen_random_uuid(), $1, $2, 'all', now() + interval '30 days', $1)`,
        [number, String(rule.id)],
    );
}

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
    const connection = createTestConnection(db);
    const requestContextService = { create: async () => ctx } as never;
    const grants = {
        withRequestLock: (c: never, id: number, work: never) =>
            withAggregateLock(connection, c, `discount-grant-request:${id}`, work),
    };
    const freezes = new SpecialTermsFreezeService(connection, grants as never);
    sender = new NonFulfilmentSenderService(
        connection,
        { createApproval } as unknown as ApprovalsClient,
        requestContextService,
        freezes,
        { onFailed: async () => 'kept' } as never,
    );
    results = new NonFulfilmentResultHandler(connection, freezes);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createApproval.mockReset();
    createApproval.mockResolvedValue({
        status: 201,
        body: { approvalId: APPROVAL, state: 'in-progress' },
    });
    await db.query(
        `TRUNCATE external_commitment_non_fulfilment_request, external_approval_result, discount_registry_entry, discount_rule, discount_grant, contract_commitment, contract, counterparty RESTART IDENTITY CASCADE`,
    );
    for (const n of ['1', '2']) {
        await db.getRepository(ContractCommitment).save({
            uuid: n === '1' ? UUID : randomUUID(),
            number: `70${n}`,
            contractId: 1,
            kind: 'amount',
            target: '1000',
            scope: 'all',
            mode: 'total',
        } as never);
    }
    await seedTerms('1', 1);
    await seedTerms('2', 2);
    await db.query(
        `INSERT INTO external_commitment_non_fulfilment_request (uuid, "documentUuid", "periodEnd", "documentVersion", "requestBody", "idempotencyKey", status, "nextRetryAt")
         VALUES (gen_random_uuid(), $1, current_date - 1, 1, '{}', $2, 'queued', now())`,
        [UUID, KEY],
    );
});

describe('freeze of the special terms of an unfulfilled commitment', () => {
    it('freezes only the discount of that commitment when the filing is answered, once', async () => {
        await sender.processDue();
        expect(await states()).toMatchObject([
            { entryFrozen: true, ruleFrozen: true, grantFrozen: true, stopped: false },
            { entryFrozen: false, ruleFrozen: false, grantFrozen: false },
        ]);
        expect(await request()).toMatchObject({ status: 'accepted', freezeState: 'frozen' });
        await sender.processDue();
        expect(createApproval).toHaveBeenCalledTimes(1);
    });

    it('freezes nothing while Work does not answer', async () => {
        createApproval.mockResolvedValue({ status: 503, body: {} });
        await sender.processDue();
        expect((await states())[0]).toMatchObject({ entryFrozen: false });
    });

    it('restores the discount when the director forgives, redelivery is a duplicate', async () => {
        await sender.processDue();
        const message = answer('approval.completed', 'approved');
        expect(await results.tryHandle(ctx, message)).toBe('applied');
        expect(await states()).toMatchObject([
            { entryFrozen: false, ruleFrozen: false, grantFrozen: false, stopped: false },
            { entryFrozen: false },
        ]);
        expect(await request()).toMatchObject({ outcome: 'approved', freezeState: 'restored' });
        expect(await results.tryHandle(ctx, message)).toBe('duplicate');
    });

    it('ends the discount on rejection through the stop end, without an actor', async () => {
        await sender.processDue();
        expect(await results.tryHandle(ctx, answer('approval.completed', 'rejected'))).toBe(
            'applied',
        );
        expect((await states())[0]).toMatchObject({
            entryFrozen: false,
            stopped: true,
            stopReason: 'commitment-not-fulfilled',
            ruleEnded: true,
            grantEnded: true,
        });
        expect((await states())[1]).toMatchObject({ stopped: false, ruleEnded: false });
    });

    it('restores on cancel and keeps frozen when a newer approval supersedes it', async () => {
        await sender.processDue();
        await results.tryHandle(
            ctx,
            answer('approval.cancelled', 'cancelled', { supersededBy: 'approval-2' }),
        );
        expect((await states())[0]).toMatchObject({ entryFrozen: true, ruleFrozen: true });
        expect(await request()).toMatchObject({ freezeState: 'frozen' });
        await db.query(`UPDATE external_commitment_non_fulfilment_request SET status = 'sent'`);
        await results.tryHandle(ctx, answer('approval.cancelled', 'cancelled'));
        expect((await states())[0]).toMatchObject({ entryFrozen: false, ruleFrozen: false });
    });

    it('a superseded cancel that arrives before our filing was accepted freezes nothing', async () => {
        await db.query(`UPDATE external_commitment_non_fulfilment_request SET status = 'sent'`);
        await results.tryHandle(
            ctx,
            answer('approval.cancelled', 'cancelled', { supersededBy: 'approval-2' }),
        );
        expect((await states())[0]).toMatchObject({ entryFrozen: false, ruleFrozen: false });
        expect(await request()).toMatchObject({ freezeState: null });
    });

    it('does not restore a discount a manager already stopped', async () => {
        await sender.processDue();
        await db.query(
            `UPDATE discount_registry_entry SET "stoppedAt" = now(), "stopReason" = 'manual' WHERE number = '1'`,
        );
        await results.tryHandle(ctx, answer('approval.completed', 'approved'));
        expect((await states())[0]).toMatchObject({ stopped: true, stopReason: 'manual' });
    });

    it('an answer that overtakes the HTTP reply decides once and is never frozen after', async () => {
        await Promise.all([
            results.tryHandle(ctx, answer('approval.completed', 'rejected')),
            sender.processDue(),
        ]);
        await results.tryHandle(ctx, answer('approval.completed', 'rejected'));
        expect(await states()).toMatchObject([
            { stopped: true, entryFrozen: false, ruleFrozen: false, grantFrozen: false },
            { stopped: false },
        ]);
    });

    it('two senders at once freeze once and publish once', async () => {
        await Promise.all([sender.processDue(), sender.processDue()]);
        expect(createApproval).toHaveBeenCalledTimes(1);
        expect((await states())[0]).toMatchObject({ entryFrozen: true });
    });
});
