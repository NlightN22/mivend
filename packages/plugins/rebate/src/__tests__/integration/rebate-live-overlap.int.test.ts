import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    QueryTooLargeError,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';
import type { RequestContext } from '@vendure/core';

import type { RebateFactPort } from '../../rebate-fact-source';
import { LIVE_REBATE_CEILING, overlappingRebate } from '../../rebate-live-overlap';

// Real Postgres: the live rebates of one partner are read under an explicit ceiling and refuse above it.
const { schema, extra } = testSchemaOptions('rebate_live_overlap');
const PARTNER = '33333333-3333-4333-8333-333333333333';
const ctx = testRequestContext as unknown as RequestContext;
let db: DataSource;

const subject = {
    owner: { kind: 'agreement', uuid: '99999999-9999-4999-8999-999999999999' },
    partnerUuid: PARTNER,
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
} as const;
const live = (count: number): Promise<unknown> =>
    db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", status, "periodFrom", "periodTo")
         SELECT gen_random_uuid(), 'N' || g, $1, 'active', '2027-01-01', '2027-12-31' FROM generate_series(1, $2) g`,
        [PARTNER, count],
    );
const run = (scope: 'outside' | null = 'outside'): Promise<string | null> =>
    overlappingRebate(
        createTestConnection(db),
        ctx,
        { scopeFilter: async () => scope } as unknown as RebateFactPort,
        subject,
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, metric varchar default 'turnover', "scaleMethod" varchar not null default 'whole-turnover', growth jsonb, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid,
        status varchar, "periodFrom" date, "periodTo" date)`);
    await db.query(
        `CREATE TABLE rebate_overlap_approval (id serial primary key, "partnerUuid" uuid, status varchar, items jsonb)`,
    );
    await db.query(
        `CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', id serial primary key, uuid uuid, number varchar, status varchar, "periodFrom" date, "periodTo" date)`,
    );
    await db.query(
        `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, "programUuid" uuid, "partnerUuid" uuid, status varchar)`,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE rebate_overlap_approval, rebate_agreement, rebate_program, rebate_program_participation`,
    );
});

describe('overlappingRebate ceiling', () => {
    it('checks every live rebate up to the ceiling', async () => {
        await live(LIVE_REBATE_CEILING);
        expect(await run()).toBeNull();
    });

    it('refuses with QueryTooLargeError above the ceiling instead of checking part of them', async () => {
        await live(LIVE_REBATE_CEILING + 1);
        await expect(run()).rejects.toBeInstanceOf(QueryTooLargeError);
    });
});

describe('overlappingRebate refusal (owner 2026-12-22: no approval lifts an overlap)', () => {
    it('names the clashing rebate when the goods overlap', async () => {
        await live(1);
        expect(await run(null)).toBe('N1');
    });

    it('does not let an approved overlap approval lift the clash', async () => {
        await live(1);
        await db.query(
            `INSERT INTO rebate_overlap_approval ("partnerUuid", status, items) VALUES ($1, 'approved', '[]')`,
            [PARTNER],
        );
        expect(await run(null)).toBe('N1');
    });

    it('lets rebates on different goods stand together', async () => {
        await live(1);
        expect(await run('outside')).toBeNull();
    });
});
