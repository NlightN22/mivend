import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { RebateGoodsScopePort, RebateReserveRateService } from '@mivend/plugin-rebate';
import {
    FloorPriceService,
    LiveRebateReserveProvider,
    type VariantFloorDetails,
} from '@mivend/plugin-price-entry';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { buildFloorRequestBody, type FloorApprovalBody } from '../../floor-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const PARTNER = '00000000-0000-4000-8000-000000000001';
const AGREEMENT = '00000000-0000-4000-8000-0000000000a1';

class AllGoods extends RebateGoodsScopePort {
    override async evaluateProducts(): Promise<Map<number, 'matched'>> {
        return new Map();
    }
}

let dataSource: DataSource;
let floors: FloorPriceService;
const { schema, extra } = testSchemaOptions('floor_rebate_reserve');
const ctx = testRequestContext;

// Purchase 100 at multiplier 9 gives the floor base 900; the highest step of 10 percent makes it 1000.
async function details(counterpartyId: number): Promise<VariantFloorDetails> {
    const all = await floors.detailsForVariants(ctx, ['1'], [counterpartyId]);
    return all.get('1') as VariantFloorDetails;
}

function bodyOf(d: VariantFloorDetails): FloorApprovalBody {
    return buildFloorRequestBody(
        {
            orderUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
            orderCode: '100200',
            currency: 'RUB',
            counterpartyId: 10,
            counterpartyErpId: 'cp-1',
            counterpartyName: 'Customer 1',
            managerErpId: 'staff-1',
            lines: [
                {
                    productId: 'p-1',
                    productName: 'Product A',
                    quantity: 1,
                    unitPrice: 950,
                    referencePrice: 1_200,
                    floorPrice: d.floorPrice,
                    purchasePrice: d.purchasePrice,
                    rebateReserve: d.rebateReserve,
                    rebateRefs: d.rebateRefs,
                },
            ],
        },
        1,
        { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
    );
}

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
        CREATE TABLE rebate_agreement ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, metric varchar default 'turnover', "scaleMethod" varchar not null default 'whole-turnover', id serial PRIMARY KEY, number varchar, uuid uuid, "partnerUuid" uuid, status varchar, "periodFrom" date, "periodTo" date, scale jsonb);
        CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', id serial PRIMARY KEY, number varchar, uuid uuid, status varchar, "periodFrom" date, "periodTo" date, scale jsonb);
        CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial PRIMARY KEY, "programUuid" uuid, "partnerUuid" uuid, status varchar);
        CREATE TABLE applicability_scope (id serial PRIMARY KEY, uuid uuid, "ownerType" varchar, "ownerUuid" uuid, purpose varchar);
        INSERT INTO product_variant ("productId") VALUES (1);`);
    const connection = createTestConnection(dataSource);
    const purchaseType = { findOne: async () => ({ code: 'purchase', ceilingMultiplier: 9 }) };
    floors = new FloorPriceService(
        { getRepository: () => purchaseType } as never,
        { getForVariants: async () => new Map([['1', 100]]) } as never,
        new LiveRebateReserveProvider(
            connection,
            new RebateReserveRateService(connection, new AllGoods()),
            { exempt: async () => new Set<number>() } as never,
        ),
    );
});

beforeEach(async () => {
    await dataSource.query(`
        INSERT INTO partner (uuid) VALUES ('${PARTNER}');
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo")
        VALUES (1, 10, current_date - 30, NULL);`);
});

afterEach(async () => {
    await dataSource.query(
        'TRUNCATE partner, partner_counterparty, rebate_agreement, rebate_program, rebate_program_participation, applicability_scope RESTART IDENTITY',
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('floor breakdown facts carry the rebate reserve (integration, real Postgres)', () => {
    it('sends the reserve and the agreement of a partner with a live agreement', async () => {
        await dataSource.query(
            `INSERT INTO rebate_agreement (number, uuid, "partnerUuid", status, "periodFrom", "periodTo", scale)
             VALUES ('7001', $1, $2, 'active', current_date - 5, current_date + 5, $3::jsonb)`,
            [
                AGREEMENT,
                PARTNER,
                JSON.stringify([
                    { threshold: 0, ratePercent: 2 },
                    { threshold: 1000, ratePercent: 10 },
                ]),
            ],
        );
        const d = await details(10);
        const body = bodyOf(d);
        expect(body.lines[0]).toMatchObject({
            floorPrice: 10,
            floorBreakdown: {
                purchasePart: 900,
                maxRebateReserve: 100,
                rebateRefs: [
                    {
                        number: '7001',
                        ratePercent: 10,
                        url: `https://manager.example.com/commercial-terms/rebate-agreements/${AGREEMENT}`,
                    },
                ],
            },
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends zero and no references for a partner without an agreement', async () => {
        const body = bodyOf(await details(10));
        expect(body.lines[0].floorBreakdown).toEqual({
            purchasePart: 900,
            maxRebateReserve: 0,
            rebateRefs: [],
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });
});
