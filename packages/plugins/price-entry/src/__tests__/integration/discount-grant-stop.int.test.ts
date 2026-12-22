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
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';

import { DiscountGrant } from '../../discount-grant.entity';
import { DiscountGrantApplyService } from '../../discount-grant-apply.service';
import { DiscountGrantStopService } from '../../discount-grant-stop.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountRule } from '../../discount-rule.entity';
import { DiscountRuleService } from '../../discount-rule.service';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';
import { MarketingActivityService } from '../../marketing-activity.service';

const TYPE = 'price-type-wholesale';
const ALLOWED = [TYPE];
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_grant_stop');
const ENTITIES = [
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
let stop: DiscountGrantStopService;
let registry: DiscountRegistryService;
let rules: DiscountRuleService;
let seq = 0;

const accessScope = {
    getActorAdministrator: async () => ({ id: '1', name: 'Manager One' }),
} as never;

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

const read = (id: number | string) =>
    dataSource.getRepository(DiscountRegistryEntry).findOneByOrFail({ id: Number(id) });
const best = () => rules.getBestPercent(ctx, TYPE, [], new Date());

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
    stop = new DiscountGrantStopService(connection, accessScope, registry, apply);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE discount_registry_entry, discount_rule, discount_grant, marketing_activity, marketing_activity_mechanic RESTART IDENTITY CASCADE`,
    );
});

describe('DiscountGrantStopService', () => {
    it('ends the rule and the grant, keeps the approved period and shows the row stopped', async () => {
        const { entry, rule } = await term();
        expect(await best()).toBe(7);

        const stopped = await stop.stop(ctx, entry.id, '  season closed  ', ALLOWED);

        expect(stopped.stopReason).toBe('season closed');
        expect(stopped.stoppedByName).toBe('Manager One');
        expect(await best()).toBeNull();
        const at = stopped.stoppedAt!.getTime();
        const savedRule = await dataSource.getRepository(DiscountRule).findOneByOrFail({
            id: rule.id,
        });
        const grant = await dataSource
            .getRepository(DiscountGrant)
            .findOneByOrFail({ discountRuleId: String(rule.id) });
        expect(savedRule.validTo!.getTime()).toBe(at);
        expect(grant.validTo.getTime()).toBe(at);
        expect((await read(entry.id)).validTo!.getTime()).toBeGreaterThan(day(29).getTime());
        const count = (status: 'stopped' | 'active' | 'expired') =>
            registry.countByStatus(ctx, status);
        expect([await count('stopped'), await count('active'), await count('expired')]).toEqual([
            1, 0, 0,
        ]);
    });

    it('keeps the first stop when two callers race, and a repeat changes nothing', async () => {
        const { entry } = await term();
        const [a, b] = await Promise.all([
            stop.stop(ctx, entry.id, 'first', ALLOWED),
            stop.stop(ctx, entry.id, 'second', ALLOWED),
        ]);
        expect(a.stopReason).toBe(b.stopReason);
        expect(a.stoppedAt).toEqual(b.stoppedAt);
        const again = await stop.stop(ctx, entry.id, 'third', ALLOWED);
        expect(again.stopReason).toBe(a.stopReason);
        expect(again.stoppedAt).toEqual(a.stoppedAt);
    });

    it('is not undone by a concurrent publication', async () => {
        for (let i = 0; i < 5; i++) {
            const { entry } = await term();
            await Promise.all([
                registry.setPublished(ctx, entry.id, true, ALLOWED),
                stop.stop(ctx, entry.id, 'closed', ALLOWED),
            ]);
            const row = await read(entry.id);
            expect([row.publishedToClient, row.stopReason]).toEqual([true, 'closed']);
            expect(row.stoppedAt).not.toBeNull();
        }
    });

    it('shows a marketing activity of the stopped row as stopped', async () => {
        const { entry } = await term();
        const activity = await dataSource.getRepository(MarketingActivity).save(
            new MarketingActivity({
                number: '3000000001',
                title: 'Spring',
                kind: 'discount',
                periodFrom: day(-1),
                periodTo: day(30),
                scope: 'all',
                grantRequestId: entry.grantRequestId!,
                registryEntryId: Number(entry.id),
                createdBy: 'manager-1',
            }),
        );
        await stop.stop(ctx, entry.id, 'closed', ALLOWED);
        const connection = createTestConnection(dataSource);
        const marketing = new MarketingActivityService(
            connection,
            {} as never,
            {} as never,
            registry,
            {} as never,
        );
        const view = await marketing.findOne(ctx, activity.id, ALLOWED);
        expect([view?.status, view?.stopReason]).toEqual(['stopped', 'closed']);
        const page = await marketing.findAllPaginated(ctx, { status: 'stopped' }, ALLOWED);
        expect(page.totalItems).toBe(1);
    });

    it.each([
        ['an unfinished approval', { status: 'pending' as const }, /approved/],
        ['ended terms', { validTo: day(-1) }, /already ended/],
        ['a discount loaded from outside', { grantRequestId: null }, /outside the portal/],
    ])('refuses %s', async (_name, over, message) => {
        const { entry } = await term(over);
        await expect(stop.stop(ctx, entry.id, 'closed', ALLOWED)).rejects.toThrow(message);
        expect((await read(entry.id)).stoppedAt).toBeNull();
    });

    it('refuses an empty reason and a price type the caller cannot see', async () => {
        const { entry } = await term();
        await expect(stop.stop(ctx, entry.id, '   ', ALLOWED)).rejects.toThrow(/reason/);
        await expect(stop.stop(ctx, entry.id, 'x'.repeat(501), ALLOWED)).rejects.toThrow(/reason/);
        await expect(
            stop.stop(ctx, entry.id, 'closed', ['price-type-confidential']),
        ).rejects.toThrow();
        expect(await best()).toBe(7);
    });
});
