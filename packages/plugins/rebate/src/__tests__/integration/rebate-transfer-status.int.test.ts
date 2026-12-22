import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateTransferStatusService } from '../../rebate-transfer-status.service';

// Real Postgres: facts in any order and twice, a refusal then a post, an unknown settlement and parallel facts.
const { schema, extra } = testSchemaOptions('rebate_transfer');
const ctx = {} as never;
const UUID = '55555555-5555-4555-8555-555555555555';

let db: DataSource;
let service: RebateTransferStatusService;

const row = async (): Promise<{ status: string; erpId: string | null; note: string | null }> =>
    (
        await db.query(
            `SELECT "erpTransferStatus" AS status, "erpId", "erpTransferNote" AS note FROM rebate_settlement`,
        )
    )[0];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid, "erpTransferStatus" varchar default 'not_sent',
        "erpId" varchar, "erpTransferNote" varchar, "updatedAt" timestamp default now())`);
    await db.query(`CREATE TABLE rebate_settlement_part (id serial primary key, uuid uuid, "settlementUuid" uuid, "organizationId" varchar, number varchar,
        amount bigint, "erpTransferStatus" varchar default 'not_sent', "erpId" varchar, "erpTransferNote" varchar, "updatedAt" timestamp default now())`);
    service = new RebateTransferStatusService(createTestConnection(db));
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(`TRUNCATE rebate_settlement, rebate_settlement_part RESTART IDENTITY`);
    await db.query(`INSERT INTO rebate_settlement (uuid) VALUES ($1)`, [UUID]);
});

describe('RebateTransferStatusService on real Postgres', () => {
    it('stores accepted then posted with the document, and a repeat changes nothing', async () => {
        expect(await service.apply(ctx, UUID, { type: 'accepted', version: 1 })).toBe('applied');
        expect(await service.apply(ctx, UUID, { type: 'accepted', version: 1 })).toBe('ignored');
        await service.apply(ctx, UUID, {
            type: 'posted',
            version: 1,
            documentId: 'doc-1',
            documentNumber: 'N-7',
        });
        expect(await row()).toEqual({ status: 'posted', erpId: 'doc-1', note: 'N-7' });
    });

    it('keeps a posted settlement posted when a late refusal arrives', async () => {
        await service.apply(ctx, UUID, {
            type: 'posted',
            version: 1,
            documentId: 'doc-1',
            documentNumber: 'N-7',
        });
        expect(
            await service.apply(ctx, UUID, { type: 'rejected', version: 1, reason: 'stale' }),
        ).toBe('ignored');
        expect((await row()).status).toBe('posted');
    });

    it('stores the reason of a refusal and reports an unknown settlement', async () => {
        await service.apply(ctx, UUID, {
            type: 'rejected',
            version: 1,
            reason: 'unknown-reference',
        });
        expect(await row()).toMatchObject({ status: 'rejected', note: 'unknown-reference' });
        expect(
            await service.apply(ctx, '66666666-6666-4666-8666-666666666666', {
                type: 'accepted',
                version: 1,
            }),
        ).toBe('unknown-settlement');
    });

    it('ends posted for parallel accepted, rejected and posted facts', async () => {
        await Promise.all([
            service.apply(ctx, UUID, { type: 'accepted', version: 1 }),
            service.apply(ctx, UUID, { type: 'rejected', version: 1, reason: 'invalid' }),
            service.apply(ctx, UUID, {
                type: 'posted',
                version: 1,
                documentId: 'd',
                documentNumber: 'n',
            }),
        ]);
        expect((await row()).status).toBe('posted');
    });

    describe('a settlement published as parts', () => {
        const P1 = '66666666-6666-4666-8666-666666666661';
        const P2 = '66666666-6666-4666-8666-666666666662';
        const posted = (
            n: number,
        ): { type: 'posted'; version: number; documentId: string; documentNumber: string } => ({
            type: 'posted' as const,
            version: 1,
            documentId: `doc-${n}`,
            documentNumber: `N-${n}`,
        });

        beforeEach(async () => {
            await db.query(
                `INSERT INTO rebate_settlement_part (uuid, "settlementUuid", "organizationId", number, amount)
                 VALUES ($1, $3, 'a', '1-01', 5), ($2, $3, 'b', '1-02', 7)`,
                [P1, P2, UUID],
            );
        });

        it('is posted only when every part is posted, and a repeat changes nothing', async () => {
            expect(await service.apply(ctx, P1, posted(1))).toBe('applied');
            expect((await row()).status).toBe('not_sent');
            expect(await service.apply(ctx, P1, posted(1))).toBe('ignored');
            expect(await service.apply(ctx, P2, posted(2))).toBe('applied');
            expect(await row()).toEqual({ status: 'posted', erpId: 'doc-1', note: 'N-1, N-2' });
        });

        it('is refused when any part is refused, with its reason', async () => {
            await service.apply(ctx, P1, posted(1));
            await service.apply(ctx, P2, { type: 'rejected', version: 1, reason: 'no contract' });
            expect(await row()).toMatchObject({ status: 'rejected', note: 'no contract' });
        });

        it('is accepted when every part at least took it', async () => {
            await service.apply(ctx, P1, { type: 'accepted', version: 1 });
            expect((await row()).status).toBe('not_sent');
            await service.apply(ctx, P2, posted(2));
            expect((await row()).status).toBe('accepted');
        });
    });
});
