import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';
import type { RequestContext } from '@vendure/core';

import { RebateBelowFloorService } from '../../rebate-below-floor.service';

// Real Postgres: which partners have a live document that allows prices below the floor; other partners are untouched.
const { schema, extra } = testSchemaOptions('rebate_below_floor');
const ctx = testRequestContext as unknown as RequestContext;
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b2';
const PROGRAM = '00000000-0000-4000-8000-0000000000c3';
let db: DataSource;
let service: RebateBelowFloorService;

const agreement = (
    partner: string,
    patch: { allowed?: boolean; status?: string; to?: string } = {},
): Promise<unknown> =>
    db.query(
        `INSERT INTO rebate_agreement (uuid, "partnerUuid", status, "periodFrom", "periodTo", "belowFloorAllowed")
         VALUES (gen_random_uuid(), $1, $2, current_date - 5, current_date + ($3)::int, $4)`,
        [partner, patch.status ?? 'active', patch.to ?? '5', patch.allowed ?? true],
    );
const program = async (
    allowed: boolean,
    participation: string,
    status = 'active',
): Promise<void> => {
    await db.query(
        `INSERT INTO rebate_program (uuid, status, "periodFrom", "periodTo", "belowFloorAllowed")
         VALUES ($1, $2, current_date - 5, current_date + 5, $3)`,
        [PROGRAM, status, allowed],
    );
    await db.query(
        `INSERT INTO rebate_program_participation ("programUuid", "partnerUuid", status) VALUES ($1, $2, $3)`,
        [PROGRAM, A, participation],
    );
};
const found = async (...partners: string[]): Promise<string[]> => [
    ...(await service.partnersAllowing(ctx, partners)),
];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`
        CREATE TABLE rebate_agreement (id serial PRIMARY KEY, uuid uuid, "partnerUuid" uuid, status varchar, "periodFrom" date, "periodTo" date, "belowFloorAllowed" boolean not null default false);
        CREATE TABLE rebate_program (id serial PRIMARY KEY, uuid uuid, status varchar, "periodFrom" date, "periodTo" date, "belowFloorAllowed" boolean not null default false);
        CREATE TABLE rebate_program_participation (id serial PRIMARY KEY, "programUuid" uuid, "partnerUuid" uuid, status varchar);`);
    service = new RebateBelowFloorService(createTestConnection(db));
});

afterEach(() =>
    db.query(`TRUNCATE rebate_agreement, rebate_program, rebate_program_participation`),
);

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

describe('partners allowing prices below the floor', () => {
    it('names a partner with a live agreement that allows it and no other partner', async () => {
        await agreement(A);
        await agreement(B, { allowed: false });
        expect(await found(A, B)).toEqual([A]);
    });

    it('is empty without the attribute and for a document that is not live', async () => {
        await agreement(A, { allowed: false });
        await agreement(A, { status: 'draft' });
        await agreement(A, { status: 'approval' });
        await agreement(A, { to: '-1' });
        expect(await found(A)).toEqual([]);
    });

    it('counts a joined program that allows it and not a withdrawn one or one without the attribute', async () => {
        await program(true, 'joined');
        expect(await found(A, B)).toEqual([A]);
        await db.query(`UPDATE rebate_program_participation SET status = 'withdrawn'`);
        expect(await found(A)).toEqual([]);
        await db.query(
            `UPDATE rebate_program_participation SET status = 'joined'; UPDATE rebate_program SET "belowFloorAllowed" = false`,
        );
        expect(await found(A)).toEqual([]);
    });

    it('names a partner once when an agreement and a program both allow it', async () => {
        await agreement(A);
        await program(true, 'joined');
        expect(await found(A)).toEqual([A]);
    });

    it('asks nothing of the database for no partners', async () => {
        expect(await found()).toEqual([]);
    });
});
