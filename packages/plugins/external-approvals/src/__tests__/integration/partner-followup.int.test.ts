import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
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
import { ExternalPartnerFollowupTask } from '../../entities/external-partner-followup-task.entity';
import { PartnerFollowupCloseHandler } from '../../partner-followup/partner-followup-close.handler';
import { PartnerFollowupFactsService } from '../../partner-followup/partner-followup-facts.service';
import { PartnerFollowupPlannerService } from '../../partner-followup/partner-followup-planner.service';
import { PartnerFollowupSenderService } from '../../partner-followup/partner-followup-sender.service';

// Real Postgres: one task per record, publishing twice has one external effect, cancel, outcome marks the record.
const { schema, extra } = testSchemaOptions('external_partner_followup');
const ctx = testRequestContext;
const createActionTask = vi.fn();
let db: DataSource;
let planner: PartnerFollowupPlannerService;
let sender: PartnerFollowupSenderService;
let closer: PartnerFollowupCloseHandler;
let uuid: string;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_partner_followup_task ORDER BY id`);
const record = async (): Promise<Record<string, unknown>> =>
    (await db.query(`SELECT * FROM partner_lifecycle_record`))[0];
const closedEvent = (outcome: string, key = uuid): string =>
    JSON.stringify({
        eventType: 'action-task.closed',
        payload: { kind: 'partner.followup', businessKey: key, outcome },
    });
const pass = async (): Promise<void> => {
    await planner.planAll();
    await sender.processDue();
};

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [ExternalPartnerFollowupTask]);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ExternalPartnerFollowupTask],
        synchronize: true,
    });
    await db.initialize();
    for (const table of [
        `partner (id serial primary key, uuid uuid, number varchar, name varchar, "retiredIntoPartnerId" int)`,
        `staff_position (id serial primary key, "administratorId" varchar)`,
        `partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
        `partner_territory_member (id serial primary key, "partnerId" int, "territoryId" int, "channelId" int, kind varchar, "validFrom" date, "validTo" date)`,
        `territory (id serial primary key, "headAdministratorId" varchar)`,
        `territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
        `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
        `partner_lifecycle_reason (id serial primary key, code varchar, title varchar default '')`,
        `partner_lifecycle_state (id serial primary key, "partnerId" int unique, state varchar)`,
        `partner_lifecycle_transition (id serial primary key, "partnerId" int, "fromState" varchar, "toState" varchar)`,
        `partner_lifecycle_record (id serial primary key, uuid uuid default gen_random_uuid(), "partnerId" int, "transitionId" int, "reasonId" int, "actionText" text, comment text, "followUpOn" date, "authorAdministratorId" varchar, "followUpOutcome" varchar, "followUpClosedAt" timestamptz, "createdAt" timestamp default now(), "updatedAt" timestamp default now())`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    const connection = createTestConnection(db);
    const requestContextService = { create: async () => ctx } as never;
    planner = new PartnerFollowupPlannerService(
        connection,
        new PartnerFollowupFactsService(connection),
        requestContextService,
        { instanceType: 'central', sourceId: 'mivend' },
    );
    sender = new PartnerFollowupSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        requestContextService,
    );
    closer = new PartnerFollowupCloseHandler(connection);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    await db.query(
        `TRUNCATE external_partner_followup_task, partner, staff_position, partner_owner_assignment, partner_territory_member, territory, territory_assignee, administrator, partner_lifecycle_reason, partner_lifecycle_state, partner_lifecycle_transition, partner_lifecycle_record RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO administrator ("customFieldsErpid") VALUES ('owner-1'), ('author-1')`,
    );
    await db.query(
        `INSERT INTO partner (uuid, number, name) VALUES (gen_random_uuid(), '10000001', 'Partner 123')`,
    );
    await db.query(`INSERT INTO staff_position ("administratorId") VALUES ('1')`);
    await db.query(
        `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES (1, 1, '2000-01-01')`,
    );
    await db.query(`INSERT INTO partner_lifecycle_reason (code, title) VALUES ('price', 'Цена')`);
    await db.query(`INSERT INTO partner_lifecycle_state ("partnerId", state) VALUES (1, 'fading')`);
    await db.query(
        `INSERT INTO partner_lifecycle_transition ("partnerId", "fromState", "toState") VALUES (1, 'active', 'fading')`,
    );
    await db.query(
        `INSERT INTO partner_lifecycle_record ("partnerId", "transitionId", "reasonId", comment, "followUpOn", "authorAdministratorId")
         VALUES (1, 1, 1, 'ask for the price list', current_date + 7, '2')`,
    );
    uuid = (await record()).uuid as string;
});

describe('partner follow-up task', () => {
    it('queues one task for a record however often the planner runs, keyed by the record uuid', async () => {
        await planner.planAll();
        await planner.planAll();
        expect(await rows()).toHaveLength(1);
        expect((await rows())[0]).toMatchObject({
            businessKey: uuid,
            ownerErpId: 'owner-1',
            revision: 1,
            sendStatus: 'queued',
        });
    });

    it('publishes once: a second pass has no external effect and the body names titles', async () => {
        await pass();
        await pass();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        expect(createActionTask.mock.calls[0][0]).toMatchObject({
            kind: 'partner.followup',
            businessKey: uuid,
            assignee: { system: 'erp', id: 'owner-1' },
            partnerFollowup: {
                partner: { number: '10000001', name: 'Partner 123' },
                state: { code: 'fading', title: 'Угасает' },
                previousState: { code: 'active' },
                reason: { code: 'price', title: 'Цена' },
            },
        });
        expect((await rows())[0]).toMatchObject({ sendStatus: 'idle', pendingBody: null });
    });

    it('two senders at once publish the claimed row once', async () => {
        await planner.planAll();
        await Promise.all([sender.processDue(), sender.processDue()]);
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('goes to the author of the record when the partner has no manager, and nowhere without both', async () => {
        await db.query(`TRUNCATE partner_owner_assignment`);
        await planner.planAll();
        expect((await rows())[0]).toMatchObject({ ownerErpId: 'author-1' });
        await db.query(`TRUNCATE external_partner_followup_task RESTART IDENTITY`);
        await db.query(`UPDATE partner_lifecycle_record SET "authorAdministratorId" = NULL`);
        await planner.planAll();
        expect(await rows()).toHaveLength(0);
    });

    it('queues nothing for a record without a follow-up date', async () => {
        await db.query(`UPDATE partner_lifecycle_record SET "followUpOn" = NULL`);
        await planner.planAll();
        expect(await rows()).toHaveLength(0);
    });

    it('keeps the task when Work is down: the row stays queued and is retried', async () => {
        createActionTask.mockRejectedValueOnce(new Error('network'));
        await pass();
        expect((await rows())[0]).toMatchObject({ sendStatus: 'queued', retryCount: 1 });
        await db.query(
            `UPDATE external_partner_followup_task SET "nextRetryAt" = now() - interval '1 minute'`,
        );
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect((await rows())[0]).toMatchObject({ sendStatus: 'idle' });
    });

    it('cancels with closed true and a higher revision when the partner is back, and does not reopen', async () => {
        await pass();
        await db.query(`UPDATE partner_lifecycle_state SET state = 'recovered'`);
        await planner.planAll();
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect(createActionTask.mock.calls[1][0]).toMatchObject({
            businessKey: uuid,
            revision: 2,
            closed: true,
        });
        expect(createActionTask.mock.calls[1][0]).not.toHaveProperty('partnerFollowup');
        await db.query(`UPDATE partner_lifecycle_state SET state = 'fading'`);
        await planner.planAll();
        expect(await rows()).toHaveLength(1);
    });

    it('cancels when the partner is merged away', async () => {
        await pass();
        await db.query(`UPDATE partner SET "retiredIntoPartnerId" = 2`);
        await pass();
        expect(createActionTask.mock.calls[1][0]).toMatchObject({ revision: 2, closed: true });
    });

    it('closes a task Work never received locally, with no call', async () => {
        await planner.planAll();
        await db.query(`UPDATE partner_lifecycle_state SET state = 'recovered'`);
        await planner.planAll();
        expect((await rows())[0]).toMatchObject({ status: 'closed', sendStatus: 'idle' });
        await sender.processDue();
        expect(createActionTask).not.toHaveBeenCalled();
    });

    it.each(['completed', 'not-needed'])(
        'marks the task and the record on the %s event, once',
        async outcome => {
            await pass();
            expect(await closer.tryHandle(ctx, closedEvent(outcome))).toBe('applied');
            expect(await closer.tryHandle(ctx, closedEvent(outcome))).toBe('duplicate');
            expect((await rows())[0]).toMatchObject({ status: 'closed', closedOutcome: outcome });
            expect(await record()).toMatchObject({
                followUpOutcome: outcome,
                followUpClosedAt: expect.any(Date),
            });
        },
    );

    it('closes the task but leaves the record unmarked when Work auto-closed it, and ignores foreign keys', async () => {
        await pass();
        expect(await closer.tryHandle(ctx, closedEvent('auto-closed'))).toBe('applied');
        expect((await record()).followUpOutcome).toBeNull();
        expect(await closer.tryHandle(ctx, closedEvent('completed', 'unknown-key'))).toBe(
            'foreign',
        );
        expect(await closer.tryHandle(ctx, closedEvent('exploded'))).toBe('rejected');
    });

    it('accepts the auto-closed event that follows our own cancel, without marking the record', async () => {
        await pass();
        await db.query(`UPDATE partner_lifecycle_state SET state = 'recovered'`);
        await pass();
        expect(createActionTask.mock.calls[1][0]).toMatchObject({ revision: 2, closed: true });
        const outcome = await closer.tryHandle(ctx, closedEvent('auto-closed'));
        expect(['applied', 'duplicate']).toContain(outcome);
        expect((await rows())[0]).toMatchObject({ status: 'closed' });
        expect((await record()).followUpOutcome).toBeNull();
    });
});
