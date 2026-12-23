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

import { earliestStart } from '../../rebate-notice';
import { replacesAnother, supersede } from '../../rebate-supersede';
import { RebateVersionService } from '../../rebate-version.service';

const OLD = '00000000-0000-4000-8000-000000000001';
const PARTNER = '00000000-0000-4000-8000-000000000009';
const { schema, extra } = testSchemaOptions('rebate_version');
let db: DataSource;
let service: RebateVersionService;
let copied: string[] = [];
let numbers = 0;

const day = (offset: number): string =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, uuid uuid primary key, number varchar, "supersedesUuid" uuid,
        "partnerUuid" uuid, "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar DEFAULT 'draft',
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint,
        "goalPartnerCommitmentUuid" uuid, "goalAmount" bigint, assortment jsonb, growth jsonb, "belowFloorAllowed" boolean,
        "goalSnapshotAmount" bigint, "scaleMethod" varchar, "recipientCounterpartyId" int, "createdByUserId" int,
        "updatedAt" timestamp)`);
    await db.query(
        `CREATE TABLE rebate_agreement_contract (uuid uuid, "agreementUuid" uuid, "contractId" int)`,
    );
    service = new RebateVersionService(
        createTestConnection(db),
        { next: async () => String((numbers += 1)) } as never,
        {
            copyScopes: async (_ctx: unknown, from: string, to: string) => {
                copied.push(`${from}>${to}`);
            },
        } as never,
    );
});

beforeEach(async () => {
    await db.query('TRUNCATE rebate_agreement, rebate_agreement_contract');
    copied = [];
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", status, "periodFrom", "periodTo", "recipientCounterpartyId", metric)
         VALUES ($1, '1', $2, 'active', $3, $4, 7, 'turnover')`,
        [OLD, PARTNER, day(-30), day(300)],
    );
    await db.query(`INSERT INTO rebate_agreement_contract VALUES (gen_random_uuid(), $1, 5)`, [
        OLD,
    ]);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(
        `SELECT uuid, status, "periodFrom"::text AS "from", "periodTo"::text AS "to", "recipientCounterpartyId" AS recipient
           FROM rebate_agreement ORDER BY ("supersedesUuid" IS NOT NULL)`,
    );

describe('a new version of a running agreement', () => {
    it('is a draft successor with the contracts, recipient and conditions', async () => {
        const made = await service.create(ctx, OLD, day(40), null);
        const [, next] = await rows();
        expect(next).toMatchObject({ uuid: made, status: 'draft', from: day(40), recipient: 7 });
        const contracts = await db.query(
            `SELECT "contractId" FROM rebate_agreement_contract WHERE "agreementUuid" = $1`,
            [made],
        );
        expect(contracts).toEqual([{ contractId: 5 }]);
        expect(copied).toEqual([`${OLD}>${made}`]);
    });

    it('refuses a start within the notice period or outside the agreement', async () => {
        for (const from of [day(5), day(400), 'soon']) {
            await expect(service.create(ctx, OLD, from, null)).rejects.toMatchObject({
                issues: ['NOTICE_PERIOD'],
            });
        }
        expect(await rows()).toHaveLength(1);
    });

    it('is made once, whoever asks at the same time', async () => {
        const [first, second] = await Promise.all([
            service.create(ctx, OLD, day(40), null),
            service.create(ctx, OLD, day(50), null),
        ]);
        expect(second).toBe(first);
        expect(await rows()).toHaveLength(2);
    });

    it('ends the replaced agreement the day before its start once it is active', async () => {
        const made = await service.create(ctx, OLD, day(40), null);
        await supersede(createTestConnection(db), ctx, made);
        const [old, next] = await rows();
        expect([old.to, next.from]).toEqual([day(39), day(40)]);
    });

    it('is not the successor of another partner, another currency or an earlier start', async () => {
        const made = await service.create(ctx, OLD, day(40), null);
        const check = () => replacesAnother(createTestConnection(db), ctx, made);
        const reset = () =>
            db.query(
                `UPDATE rebate_agreement SET "partnerUuid" = $1, currency = 'RUB', "periodFrom" =
                    CASE WHEN uuid = $2 THEN $3::date ELSE $4::date END`,
                [PARTNER, made, day(40), day(-30)],
            );
        await reset();
        await expect(check()).resolves.toBe(false);
        for (const change of [`"partnerUuid" = '${OLD}'`, `currency = 'USD'`]) {
            await db.query(`UPDATE rebate_agreement SET ${change} WHERE uuid = $1`, [made]);
            await expect(check()).resolves.toBe(true);
            await reset();
        }
        await db.query(`UPDATE rebate_agreement SET "periodFrom" = $2 WHERE uuid = $1`, [
            made,
            day(-30),
        ]);
        await expect(check()).resolves.toBe(true);
    });
});

describe('the earliest start of new terms', () => {
    it('counts ten Monday to Friday days', () => {
        expect(earliestStart('2027-01-01')).toBe('2027-01-15');
        expect(earliestStart('2027-01-04')).toBe('2027-01-18');
    });
});
