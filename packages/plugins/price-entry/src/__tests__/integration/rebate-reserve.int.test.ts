import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    RebateGoodsScopePort,
    RebateReserveRateService,
    type PartnerScopeVerdict,
} from '@mivend/plugin-rebate';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { BelowFloorExemptionService } from '../../below-floor-exemption.service';
import { DocumentScopePort } from '../../document-scope.port';
import { LiveRebateReserveProvider } from '../../rebate-reserve.provider';

const PARTNER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const A1 = '00000000-0000-4000-8000-0000000000a1';
const A2 = '00000000-0000-4000-8000-0000000000a2';
const PROGRAM = '00000000-0000-4000-8000-0000000000b1';
const SCOPE = '00000000-0000-4000-8000-0000000000c1';
const scale = (...rates: number[]): string =>
    JSON.stringify(rates.map((ratePercent, i) => ({ threshold: i * 1000, ratePercent })));

class FakeGoods extends RebateGoodsScopePort {
    verdict: PartnerScopeVerdict = 'matched';
    matchedProducts = new Set<number>([1]);
    override async evaluateProducts(
        _ctx: never,
        _scope: string,
        ids: number[],
    ): Promise<Map<number, PartnerScopeVerdict>> {
        return new Map(
            ids.map(id => [
                id,
                this.verdict === 'matched' && !this.matchedProducts.has(id)
                    ? 'not_matched'
                    : this.verdict,
            ]),
        );
    }
}

let dataSource: DataSource;
let provider: LiveRebateReserveProvider;
const goods = new FakeGoods();
const { schema, extra } = testSchemaOptions('price_entry_reserve');
const ctx = testRequestContext;
const bases = new Map([['1', 900]]);

const agreement = (
    uuid: string,
    rates: number[],
    partner = PARTNER,
    status = 'active',
): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO rebate_agreement (number, uuid, "partnerUuid", status, "periodFrom", "periodTo", scale)
         VALUES ($1, $2, $3, $4, current_date - 5, current_date + 5, $5::jsonb)`,
        [uuid.slice(-2), uuid, partner, status, scale(...rates)],
    );

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
    });
    await dataSource.initialize();
    await dataSource.query(`
        CREATE TABLE partner (id serial PRIMARY KEY, uuid uuid);
        CREATE TABLE partner_counterparty (id serial PRIMARY KEY, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date);
        CREATE TABLE product_variant (id serial PRIMARY KEY, "productId" int);
        CREATE TABLE discount_grant (id serial PRIMARY KEY, "frozenAt" timestamp, "allowsBelowFloor" boolean, "validTo" timestamp, "sourceApprovalRequestId" varchar);
        CREATE TABLE discount_grant_counterparty ("discountGrantId" int, "counterpartyId" int);
        CREATE TABLE rebate_agreement ("belowFloorAllowed" boolean not null default false, "commitmentTerms" jsonb, metric varchar default 'turnover', "scaleMethod" varchar not null default 'whole-turnover', id serial PRIMARY KEY, number varchar, uuid uuid, "partnerUuid" uuid, status varchar, "periodFrom" date, "periodTo" date, scale jsonb);
        CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, growth jsonb, metric varchar default 'turnover', id serial PRIMARY KEY, number varchar, uuid uuid, status varchar, "periodFrom" date, "periodTo" date, scale jsonb);
        CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial PRIMARY KEY, "programUuid" uuid, "partnerUuid" uuid, status varchar);
        CREATE TABLE applicability_scope (id serial PRIMARY KEY, uuid uuid, "ownerType" varchar, "ownerUuid" uuid, purpose varchar);
        INSERT INTO product_variant ("productId") VALUES (1), (2);`);
    const connection = createTestConnection(dataSource);
    provider = new LiveRebateReserveProvider(
        connection,
        new RebateReserveRateService(connection, goods),
        new BelowFloorExemptionService(connection),
    );
});

beforeEach(async () => {
    await dataSource.query(`
        INSERT INTO partner (uuid) VALUES ('${PARTNER}'), ('${OTHER}');
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo")
        VALUES (1, 10, current_date - 30, NULL), (2, 20, current_date - 30, NULL);`);
    goods.verdict = 'matched';
});

afterEach(async () => {
    await dataSource.query(
        'TRUNCATE discount_grant, discount_grant_counterparty, partner, partner_counterparty, rebate_agreement, rebate_program, rebate_program_participation, applicability_scope RESTART IDENTITY',
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const grant = (counterparty: number, allows: boolean, daysLeft: number): Promise<unknown> =>
    dataSource.query(
        `WITH g AS (INSERT INTO discount_grant ("allowsBelowFloor", "validTo", "sourceApprovalRequestId")
                    VALUES ($1, now() + ($2 || ' days')::interval, gen_random_uuid()::text) RETURNING id)
         INSERT INTO discount_grant_counterparty SELECT id, $3 FROM g`,
        [allows, String(daysLeft), counterparty],
    );

describe('rebate reserve (integration, real Postgres)', () => {
    it('lifts the reserve of a counterparty of a live below-floor document, and only of it', async () => {
        await agreement(A1, [5, 10]);
        await agreement(A2, [5, 10], OTHER);
        await grant(10, true, 5);
        expect((await provider.unitReserves(ctx, [10], bases)).size).toBe(0);
        expect((await provider.unitReserves(ctx, [20], bases)).get('1')?.reserve).toBe(100);
    });

    it('keeps the reserve when the document lacks the attribute or has ended', async () => {
        await agreement(A1, [5, 10]);
        await grant(10, false, 5);
        await grant(10, true, -1);
        expect((await provider.unitReserves(ctx, [10], bases)).get('1')?.reserve).toBe(100);
    });

    it('keeps the reserve when the applicability scope of the document does not take the counterparty', async () => {
        await agreement(A1, [5, 10]);
        await grant(10, true, 5);
        const scopes = new DocumentScopePort();
        scopes.register({
            outside: async (_ctx: unknown, requests: string[]) => new Set(requests),
        } as never);
        const scoped = new BelowFloorExemptionService(createTestConnection(dataSource), scopes);
        expect([...(await scoped.exempt(ctx, [10]))]).toEqual([]);
        expect([
            ...(await new BelowFloorExemptionService(createTestConnection(dataSource)).exempt(
                ctx,
                [10],
            )),
        ]).toEqual([10]);
    });

    it('counts only the counterparties still reserved when a set mixes both', async () => {
        await agreement(A1, [5, 10]);
        await agreement(A2, [5], OTHER);
        await grant(10, true, 5);
        expect((await provider.unitReserves(ctx, [10, 20], bases)).get('1')?.reserve).toBe(
            Math.ceil(900 / 0.95) - 900,
        );
    });

    it('reads a set at the cap of a below-floor request (200 counterparties) with the same outcome as the small set', async () => {
        await agreement(A1, [5, 10]);
        await agreement(A2, [5], OTHER);
        await grant(10, true, 5);
        const others = Array.from({ length: 198 }, (_, i) => 1_000 + i);
        const small = await provider.unitReserves(ctx, [10, 20], bases);
        const atCap = await provider.unitReserves(ctx, [10, 20, ...others], bases);
        expect(atCap.get('1')?.reserve).toBe(small.get('1')?.reserve);
        expect(atCap.get('1')?.reserve).toBeGreaterThan(0);
    });

    it('adds the highest step of a three-step scale: floor 900 at 10 percent is 1000', async () => {
        await agreement(A1, [2, 5, 10]);
        const reserves = await provider.unitReserves(ctx, [10], bases);
        expect(reserves.get('1')?.reserve).toBe(100);
    });

    it('takes the highest step of a volume scale, whose thresholds are kilograms', async () => {
        await agreement(A1, [3, 5]);
        const kilograms = JSON.stringify([{ threshold: 10_000, ratePercent: 10 }]);
        await dataSource.query(`UPDATE rebate_agreement SET scale = $1::jsonb`, [kilograms]);
        const reserves = await provider.unitReserves(ctx, [10], bases);
        expect(reserves.get('1')?.reserve).toBe(100);
    });

    it('sums the highest rates of two agreements covering the same goods', async () => {
        await agreement(A1, [5, 10]);
        await agreement(A2, [2, 5]);
        expect((await provider.unitReserves(ctx, [10], bases)).get('1')?.reserve).toBe(
            Math.ceil(900 / 0.85) - 900,
        );
    });

    it('names the agreements that make up the reserve with their highest rates', async () => {
        await agreement(A1, [5, 10]);
        await agreement(A2, [2, 5]);
        const refs = (await provider.unitReserves(ctx, [10], bases)).get('1')?.refs ?? [];
        expect([...refs].sort((a, b) => a.number.localeCompare(b.number))).toEqual([
            { number: A1.slice(-2), ratePercent: 10, uuid: A1, kind: 'agreement' },
            { number: A2.slice(-2), ratePercent: 5, uuid: A2, kind: 'agreement' },
        ]);
    });

    it('is zero for a partner without a live agreement or program, and for an ended one', async () => {
        await agreement(A1, [10], OTHER);
        await agreement(A2, [10], PARTNER, 'ended');
        expect((await provider.unitReserves(ctx, [10], bases)).size).toBe(0);
        expect((await provider.unitReserves(ctx, [999], bases)).size).toBe(0);
    });

    it('adds nothing for a variant outside the goods scope of the agreement', async () => {
        await agreement(A1, [10]);
        await dataSource.query(
            `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose) VALUES ($1, 'rebate-agreement', $2, 'goods')`,
            [SCOPE, A1],
        );
        const two = new Map([
            ['1', 900],
            ['2', 900],
        ]);
        const reserves = await provider.unitReserves(ctx, [10], two);
        expect(reserves.get('1')?.reserve).toBe(100);
        expect(reserves.has('2')).toBe(false);
    });

    it('fails closed when the goods scope cannot be decided', async () => {
        await agreement(A1, [10]);
        await dataSource.query(
            `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose) VALUES ($1, 'rebate-agreement', $2, 'goods')`,
            [SCOPE, A1],
        );
        goods.verdict = 'unknown';
        await expect(provider.unitReserves(ctx, [10], bases)).rejects.toThrow(/cannot be read/);
    });

    it('fails closed on an unreadable scale', async () => {
        await dataSource.query(
            `INSERT INTO rebate_agreement (number, uuid, "partnerUuid", status, "periodFrom", "periodTo", scale)
             VALUES ('1', $1, $2, 'active', current_date - 5, current_date + 5, '[]'::jsonb)`,
            [A1, PARTNER],
        );
        await expect(provider.unitReserves(ctx, [10], bases)).rejects.toThrow(/cannot be read/);
    });

    it('a suspended agreement still adds its reserve', async () => {
        await agreement(A1, [2, 5, 10], PARTNER, 'suspended');
        expect((await provider.unitReserves(ctx, [10], bases)).get('1')?.reserve).toBe(100);
    });

    it('counts a joined program of the partner', async () => {
        await dataSource.query(
            `INSERT INTO rebate_program (number, uuid, status, "periodFrom", "periodTo", scale)
             VALUES ('7', $1, 'active', current_date - 5, current_date + 5, $2::jsonb)`,
            [PROGRAM, scale(5, 10)],
        );
        await dataSource.query(
            `INSERT INTO rebate_program_participation ("programUuid", "partnerUuid", status) VALUES ($1, $2, 'joined')`,
            [PROGRAM, PARTNER],
        );
        const unit = (await provider.unitReserves(ctx, [10], bases)).get('1');
        expect(unit?.reserve).toBe(100);
        expect(unit?.refs).toEqual([
            { number: '7', ratePercent: 10, uuid: PROGRAM, kind: 'program' },
        ]);
    });

    describe('a rebate document that allows prices below the floor (#529)', () => {
        const allow = (uuid: string): Promise<unknown> =>
            dataSource.query(
                `UPDATE rebate_agreement SET "belowFloorAllowed" = true WHERE uuid = $1`,
                [uuid],
            );

        it('lifts the whole reserve of the partner counterparties, the other agreements included', async () => {
            await agreement(A1, [10]);
            await agreement(A2, [5]);
            await allow(A1);
            expect((await provider.unitReserves(ctx, [10], bases)).size).toBe(0);
        });

        it('leaves the reserve of another partner counterparties as it was', async () => {
            await agreement(A1, [10]);
            await agreement(A2, [10], OTHER);
            await allow(A1);
            expect((await provider.unitReserves(ctx, [10, 20], bases)).get('1')?.reserve).toBe(
                Math.ceil(900 / 0.9) - 900,
            );
        });

        it('does not lift it for an ended agreement, but does for a joined program that allows it', async () => {
            await agreement(A1, [10], PARTNER, 'ended');
            await allow(A1);
            await agreement(A2, [10]);
            expect((await provider.unitReserves(ctx, [10], bases)).get('1')?.reserve).toBe(
                Math.ceil(900 / 0.9) - 900,
            );
            await dataSource.query(
                `INSERT INTO rebate_program (number, uuid, status, "periodFrom", "periodTo", scale, "belowFloorAllowed")
                 VALUES ('P1', $1, 'active', current_date - 5, current_date + 5, $2::jsonb, true)`,
                [PROGRAM, scale(8)],
            );
            await dataSource.query(
                `INSERT INTO rebate_program_participation ("programUuid", "partnerUuid", status) VALUES ($1, $2, 'joined')`,
                [PROGRAM, PARTNER],
            );
            expect((await provider.unitReserves(ctx, [10], bases)).get('1')).toBeUndefined();
        });
    });
});
