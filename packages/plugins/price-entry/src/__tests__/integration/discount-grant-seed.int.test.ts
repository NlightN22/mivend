import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';

import { DiscountGrant } from '../../discount-grant.entity';
import { DiscountGrantApplyService } from '../../discount-grant-apply.service';
import { DiscountGrantRequest } from '../../discount-grant-request.entity';
import { DiscountGrantSeedService } from '../../discount-grant-seed.service';
import type { SeedGrantInput } from '../../discount-grant-seed.service';
import { GrantBenefitService } from '../../grant-benefit.service';
import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountRule } from '../../discount-rule.entity';
import { DiscountRuleService } from '../../discount-rule.service';
import { GrantRequestPort } from '../../grant-request.port';

// Real Postgres: the seed settles through the production apply code and must not send anything to the approvals port.
const ENTITIES = [
    Counterparty,
    Partner,
    PartnerCounterparty,
    DiscountRule,
    DiscountGrant,
    DiscountGrantRequest,
    DiscountRegistryEntry,
];
const { schema, extra } = testSchemaOptions('discount_grant_seed');
let dataSource: DataSource;
let seeds: DiscountGrantSeedService;
let enqueued = 0;

const input = (over: Partial<SeedGrantInput> = {}): SeedGrantInput => ({
    key: 'g1',
    counterpartyErpIds: ['cp-1'],
    priceTypeCode: 'WHOLESALE',
    percent: 8,
    validTo: '2099-01-01T00:00:00.000Z',
    justification: 'seed',
    decision: 'approved',
    ...over,
});
const count = async (table: string): Promise<number> =>
    Number((await dataSource.query(`SELECT count(*) FROM ${table}`))[0].count);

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
    let sequence = 1000;
    const numbering = { next: async () => String(++sequence) } as never;
    const registry = new DiscountRegistryService(connection, numbering);
    const apply = new DiscountGrantApplyService(
        connection,
        new DiscountRuleService(connection, registry),
        registry,
    );
    const port = new GrantRequestPort();
    port.register({
        enqueue: async () => {
            enqueued++;
        },
    });
    const work = new DiscountGrantWorkRequestService(
        connection,
        { getActorErpId: async () => null, getActorAdministrator: async () => null } as never,
        numbering,
        registry,
        port,
        { evaluate: async () => ({ findings: [], strongestConsequence: null }) } as never,
        { plan: async () => null } as never,
        new GrantBenefitService(connection, {} as never),
        { assertWithinCaps: async () => undefined } as never,
    );
    seeds = new DiscountGrantSeedService(connection, work, apply);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    enqueued = 0;
    await dataSource.query(
        `TRUNCATE discount_grant_request, discount_registry_entry, discount_grant, discount_rule, counterparty RESTART IDENTITY CASCADE`,
    );
    await dataSource.getRepository(Counterparty).save(
        ['cp-1', 'cp-2'].map(
            erpId =>
                new Counterparty({
                    erpId,
                    legalName: erpId,
                    shortName: erpId,
                    isActive: true,
                } as never),
        ),
    );
});

describe('DiscountGrantSeedService', () => {
    it('an approved seed creates the rule, the grant and a materialized registry entry, and sends nothing', async () => {
        await seeds.seed(ctx, input());
        expect(await count('discount_rule')).toBe(1);
        expect(await count('discount_grant')).toBe(1);
        const [row] = await dataSource.query(`SELECT status FROM discount_grant_request`);
        expect(row.status).toBe('approved');
        const [entry] = await dataSource.query(`SELECT status FROM discount_registry_entry`);
        expect(entry.status).toBe('materialized');
        expect(enqueued).toBe(0);
    });

    it('a rejected seed settles the request and creates no rule or grant', async () => {
        await seeds.seed(ctx, input({ decision: 'rejected' }));
        expect(await count('discount_rule')).toBe(0);
        expect(await count('discount_grant')).toBe(0);
        const [row] = await dataSource.query(`SELECT status FROM discount_grant_request`);
        expect(row.status).toBe('rejected');
    });

    it('a pending seed stays filed', async () => {
        await seeds.seed(ctx, input({ decision: 'pending' }));
        const [row] = await dataSource.query(`SELECT status FROM discount_grant_request`);
        expect(row.status).toBe('submitted');
        expect(await count('discount_grant')).toBe(0);
        expect(await count('discount_registry_entry')).toBe(1);
    });

    it('importing the same key again changes nothing, another key adds one', async () => {
        await seeds.seed(ctx, input());
        await seeds.seed(ctx, input());
        await seeds.seed(ctx, input({ decision: 'rejected' }));
        expect(await count('discount_grant_request')).toBe(1);
        expect(await count('discount_registry_entry')).toBe(1);
        await seeds.seed(ctx, input({ key: 'g2', counterpartyErpIds: ['cp-1', 'cp-2'] }));
        expect(await count('discount_grant_request')).toBe(2);
    });

    it('an unknown counterparty fails and leaves nothing behind', async () => {
        await expect(seeds.seed(ctx, input({ counterpartyErpIds: ['nope'] }))).rejects.toThrow(
            /unknown/,
        );
        expect(await count('discount_grant_request')).toBe(0);
    });
});
