import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';

import { RebateRecipientChangeService } from '../../rebate-recipient-change.service';

const AGREEMENT = '00000000-0000-4000-8000-000000000001';
const PARTNER = '00000000-0000-4000-8000-000000000009';
const { schema, extra } = testSchemaOptions('rebate_recipient_change');
let db: DataSource;
let service: RebateRecipientChangeService;
let filed: string[] = [];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE partner_counterparty ("partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE rebate_agreement (uuid uuid primary key, status varchar, "partnerUuid" uuid,
        "recipientCounterpartyId" int, "updatedAt" timestamp)`);
    await db.query(`CREATE TABLE rebate_recipient_change (uuid uuid primary key, "agreementUuid" uuid,
        "counterpartyId" int, status varchar DEFAULT 'approval', "updatedAt" timestamp)`);
    await db.query(
        `CREATE UNIQUE INDEX ON rebate_recipient_change ("agreementUuid") WHERE status = 'approval'`,
    );
    service = new RebateRecipientChangeService(
        createTestConnection(db),
        {
            enqueue: async (_c: unknown, _a: string, _e: string, change: { uuid: string }) => {
                filed.push(change.uuid);
            },
        } as never,
        { getActorErpId: async () => 'erp-user' } as never,
    );
});

beforeEach(async () => {
    await db.query(
        'TRUNCATE partner, partner_counterparty, rebate_agreement, rebate_recipient_change',
    );
    filed = [];
    await db.query(`INSERT INTO partner (id, uuid) VALUES (1, $1)`, [PARTNER]);
    await db.query(
        `INSERT INTO partner_counterparty VALUES (1, 10, '2020-01-01', NULL), (1, 11, '2020-01-01', NULL),
            (1, 12, '2020-01-01', NULL)`,
    );
    await db.query(`INSERT INTO rebate_agreement VALUES ($1, 'active', $2, 10, now())`, [
        AGREEMENT,
        PARTNER,
    ]);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

const recipient = async (): Promise<number> =>
    (await db.query(`SELECT "recipientCounterpartyId" AS r FROM rebate_agreement`))[0].r;
const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: { code: string }) => e.code,
    );

describe('replacing the recipient of a filed agreement', () => {
    it('keeps the old one until the request is approved', async () => {
        await service.request(ctx, AGREEMENT, 11);
        expect([filed.length, await recipient()]).toEqual([1, 10]);
        await service.decide(ctx, filed[0], true);
        expect(await recipient()).toBe(11);
        await expect(service.decide(ctx, filed[0], true)).resolves.toMatchObject({
            applied: false,
        });
    });

    it('keeps the old one when the request is refused or the new one left the partner', async () => {
        await service.request(ctx, AGREEMENT, 11);
        await service.decide(ctx, filed[0], false);
        await service.request(ctx, AGREEMENT, 12);
        await db.query(
            `UPDATE partner_counterparty SET "validTo" = current_date WHERE "counterpartyId" = 12`,
        );
        await service.decide(ctx, filed[1], true);
        expect(await recipient()).toBe(10);
    });

    it('files one request at a time, whoever asks at once', async () => {
        const results = await Promise.all(
            [11, 12].map(id => code(service.request(ctx, AGREEMENT, id))),
        );
        expect(results.sort()).toEqual(['NOT_EDITABLE', 'ok']);
        expect(filed).toHaveLength(1);
    });

    it('refuses a draft, the same recipient and a stranger', async () => {
        expect(await code(service.request(ctx, AGREEMENT, 10))).toBe('BAD_TRANSITION');
        expect(await code(service.request(ctx, AGREEMENT, 99))).toBe('RECIPIENT_NOT_OF_PARTNER');
        await db.query(`UPDATE rebate_agreement SET status = 'draft'`);
        expect(await code(service.request(ctx, AGREEMENT, 11))).toBe('BAD_TRANSITION');
    });
});
