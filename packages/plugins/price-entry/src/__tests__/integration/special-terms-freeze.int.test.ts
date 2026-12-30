import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';
import { Contract, ContractCommitment, Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';

import { DiscountGrant } from '../../discount-grant.entity';
import { DiscountGrantApplyService } from '../../discount-grant-apply.service';
import { SpecialTermsFreezeService } from '../../special-terms-freeze.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountRule } from '../../discount-rule.entity';
import { DiscountRuleService } from '../../discount-rule.service';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';

const TYPE = 'price-type-wholesale';
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_freeze');
const ENTITIES = [
    Contract,
    ContractCommitment,
    Counterparty,
    Partner,
    PartnerCounterparty,
    DiscountRegistryEntry,
    DiscountRule,
    DiscountGrant,
    MarketingActivity,
    MarketingActivityMechanic,
    MarketingBudgetConsumption,
];

let dataSource: DataSource;
let freeze: SpecialTermsFreezeService;
let registry: DiscountRegistryService;
let rules: DiscountRuleService;
let seq = 0;

async function term(
    over: Partial<DiscountRegistryEntry> = {},
): Promise<{ entry: DiscountRegistryEntry; rule: DiscountRule }> {
    const n = ++seq;
    const rule = await dataSource.getRepository(DiscountRule).save(
        new DiscountRule({
            erpId: `portal-${n}`,
            priceTypeCode: TYPE,
            facetCode: null,
            facetValueCode: null,
            percent: 7,
            validFrom: day(-1),
            validTo: day(30),
        }),
    );
    await dataSource.getRepository(DiscountGrant).save(
        new DiscountGrant({
            number: String(n),
            discountRuleId: String(rule.id),
            scopeType: 'all',
            validTo: day(30),
            sourceApprovalRequestId: String(n),
        }),
    );
    const entry = await dataSource.getRepository(DiscountRegistryEntry).save(
        new DiscountRegistryEntry({
            number: String(2000000000 + n),
            status: 'materialized',
            grantRequestId: String(n),
            discountRuleId: String(rule.id),
            priceTypeCode: TYPE,
            percent: 7,
            validFrom: day(-1),
            validTo: day(30),
            counterpartyIds: null,
            ...over,
        } as never),
    );
    return { entry, rule };
}

const read = (id: number | string): Promise<DiscountRegistryEntry> =>
    dataSource.getRepository(DiscountRegistryEntry).findOneByOrFail({ id: Number(id) });
const best = (): Promise<number | null> => rules.getBestPercent(ctx, TYPE, [], new Date());

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    await bootstrap.query('SELECT pg_advisory_lock(470001)');
    await bootstrap.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
    await bootstrap.query('SELECT pg_advisory_unlock(470001)');
    await bootstrap.destroy();
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    registry = new DiscountRegistryService(connection, {} as never);
    rules = new DiscountRuleService(connection, registry);
    const apply = new DiscountGrantApplyService(connection, rules, registry);
    freeze = new SpecialTermsFreezeService(connection, apply);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE discount_registry_entry, discount_rule, discount_grant, contract_commitment, contract RESTART IDENTITY CASCADE`,
    );
});

const COMMITMENT = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

async function commitment(uuid: string, number: string): Promise<number> {
    const saved = await dataSource.getRepository(ContractCommitment).save({
        uuid,
        number,
        contractId: 1,
        kind: 'amount',
        target: '1000',
        scope: 'all',
        mode: 'total',
    } as never);
    return Number((saved as unknown as { id: number }).id);
}

describe('SpecialTermsFreezeService', () => {
    it('suspends only the linked discount from price calculation and restores it', async () => {
        const own = await commitment(COMMITMENT, '701');
        const other = await commitment('7f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f', '702');
        const a = await term({ contractCommitmentId: own });
        await term({ contractCommitmentId: other, percent: 3 } as never);
        await dataSource.query(`UPDATE discount_rule SET percent = 3 WHERE id <> $1`, [a.rule.id]);
        expect(await best()).toBe(7);

        expect(await freeze.freeze(ctx, COMMITMENT)).toBe(1);
        expect(await best()).toBe(3);
        expect((await read(a.entry.id)).frozenAt).not.toBeNull();
        expect(await freeze.freeze(ctx, COMMITMENT)).toBe(0);

        expect(await freeze.restore(ctx, COMMITMENT)).toBe(1);
        expect(await best()).toBe(7);
        expect(await freeze.restore(ctx, COMMITMENT)).toBe(0);
    });

    it('ends a frozen discount like an early stop and never restores it afterwards', async () => {
        const own = await commitment(COMMITMENT, '701');
        const a = await term({ contractCommitmentId: own });
        await freeze.freeze(ctx, COMMITMENT);
        expect(await freeze.end(ctx, COMMITMENT)).toBe(1);
        const row = await read(a.entry.id);
        expect(row).toMatchObject({ stopReason: 'commitment-not-fulfilled', frozenAt: null });
        expect(row.stoppedAt).not.toBeNull();
        expect(await best()).toBeNull();
        expect(await freeze.restore(ctx, COMMITMENT)).toBe(0);
        expect(await freeze.end(ctx, COMMITMENT)).toBe(0);
    });

    it('concurrent freeze, restore and end leave one consistent state', async () => {
        const own = await commitment(COMMITMENT, '701');
        const a = await term({ contractCommitmentId: own });
        await Promise.all([
            freeze.freeze(ctx, COMMITMENT),
            freeze.restore(ctx, COMMITMENT),
            freeze.end(ctx, COMMITMENT),
            freeze.freeze(ctx, COMMITMENT),
        ]);
        await freeze.end(ctx, COMMITMENT);
        const row = await read(a.entry.id);
        expect(row.stoppedAt).not.toBeNull();
        expect(await best()).toBeNull();
        const [rule] = await dataSource.query(
            `SELECT "frozenAt", "validTo" < now() + interval '1 day' AS ended FROM discount_rule`,
        );
        expect(rule.ended).toBe(true);
    });
});
