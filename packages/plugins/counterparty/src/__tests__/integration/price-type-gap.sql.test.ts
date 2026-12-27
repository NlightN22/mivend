import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { partnerPriceTypeIdSql } from '@mivend/plugin-customer-pricing';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PORTAL_COUNTERPARTY_SQL, UNRESOLVED_PRICE_TYPE_SQL } from '../../price-type-gap.service';

@Entity('customer')
class TestCustomer {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar', nullable: true }) customFieldsCounterpartyid!: string | null;
    @Column({ type: 'varchar', nullable: true }) customFieldsPortalrole!: string | null;
}

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) shortName!: string;
}

@Entity('partner')
class TestPartner {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int', nullable: true }) priceTypeId!: number | null;
}

@Entity('partner_counterparty')
class TestPartnerCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('price_type')
class TestPriceType {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
}

@Entity('customer_price_type')
class TestCustomerPriceType {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) customerId!: string;
    @Column({ type: 'int' }) priceTypeId!: number;
}

const { schema, extra } = testSchemaOptions('price_type_gap');
let dataSource: DataSource;
const entities = [
    TestCustomer,
    TestCounterparty,
    TestPartner,
    TestPartnerCounterparty,
    TestPriceType,
    TestCustomerPriceType,
];

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities,
        synchronize: true,
    });
    await dataSource.initialize();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    for (const entity of entities) await dataSource.getRepository(entity).clear();
});

async function priceType(isActive = true): Promise<number> {
    return (await dataSource.getRepository(TestPriceType).save({ isActive })).id;
}

async function seed(
    name: string,
    opts: {
        partnerType?: number | null;
        linked?: boolean;
        erpType?: number;
        closed?: boolean;
    } = {},
): Promise<string> {
    const cp = await dataSource.getRepository(TestCounterparty).save({ shortName: name });
    const cu = await dataSource.getRepository(TestCustomer).save({
        customFieldsCounterpartyid: String(cp.id),
    });
    if (opts.linked !== false) {
        const pa = await dataSource
            .getRepository(TestPartner)
            .save({ priceTypeId: opts.partnerType ?? null });
        await dataSource.getRepository(TestPartnerCounterparty).save({
            partnerId: pa.id,
            counterpartyId: cp.id,
            validTo: opts.closed ? '2020-01-01' : null,
        });
    }
    if (opts.erpType) {
        await dataSource
            .getRepository(TestCustomerPriceType)
            .save({ customerId: cu.id, priceTypeId: opts.erpType });
    }
    return cu.id;
}

async function gaps(): Promise<string[]> {
    const rows: Array<{ shortName: string }> = await dataSource.query(
        `SELECT c."shortName" FROM counterparty c WHERE ${PORTAL_COUNTERPARTY_SQL} AND ${UNRESOLVED_PRICE_TYPE_SQL} ORDER BY c."shortName"`,
    );
    return rows.map(r => r.shortName);
}

async function partnerType(customerId: string): Promise<number | null> {
    const rows: Array<{ id: number | null }> = await dataSource.query(
        `SELECT ${partnerPriceTypeIdSql('$1')} AS id`,
        [customerId],
    );
    return rows[0]?.id ?? null;
}

describe('partnerPriceTypeIdSql', () => {
    it('resolves the active type of the partner of the customer counterparty', async () => {
        const pt = await priceType();
        expect(await partnerType(await seed('a', { partnerType: pt }))).toBe(pt);
    });

    it('is null for an unset partner type, an inactive type, no partner and a closed link', async () => {
        const off = await priceType(false);
        const on = await priceType();
        const cases = [
            await seed('unset'),
            await seed('inactive', { partnerType: off }),
            await seed('unlinked', { linked: false }),
            await seed('closed', { partnerType: on, closed: true }),
        ];
        for (const id of cases) expect(await partnerType(id)).toBeNull();
    });

    it('keeps two partners isolated', async () => {
        const a = await priceType();
        const b = await priceType();
        const ca = await seed('a', { partnerType: a });
        const cb = await seed('b', { partnerType: b });
        expect([await partnerType(ca), await partnerType(cb)]).toEqual([a, b]);
    });
});

describe('price type gap predicate', () => {
    it('lists counterparties with neither a partner type nor an ERP type', async () => {
        const pt = await priceType();
        const off = await priceType(false);
        await seed('partner-type', { partnerType: pt });
        await seed('erp-type', { erpType: pt });
        await seed('unset-partner');
        await seed('inactive-type', { partnerType: off });
        await seed('no-partner', { linked: false });
        await seed('closed-link', { partnerType: pt, closed: true });
        expect(await gaps()).toEqual([
            'closed-link',
            'inactive-type',
            'no-partner',
            'unset-partner',
        ]);
    });

    it('skips counterparties without a portal customer', async () => {
        const cp = await dataSource
            .getRepository(TestCounterparty)
            .save({ shortName: 'no-portal' });
        expect(cp.id).toBeGreaterThan(0);
        expect(await gaps()).toEqual([]);
    });
});
