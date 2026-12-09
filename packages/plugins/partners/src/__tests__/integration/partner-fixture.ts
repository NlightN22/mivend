import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, ForbiddenError, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty, type CounterpartyService } from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { Partner } from '../../entities/partner.entity';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerLinkService } from '../../partner-link.service';
import { PartnerReadService } from '../../partner-read.service';
import { PartnerScopeService } from '../../partner-scope.service';
import { PartnerWriteService } from '../../partner-write.service';

const ENTITIES = [Partner, PartnerCounterparty, Counterparty];

export interface PartnerFixture {
    schema: string;
    dataSource: DataSource;
    ctx: RequestContext;
    state: {
        priceTypeAllowed: boolean;
        scope: { kind: string; administratorId?: number; teamManagerIds?: string[] };
    };
    read: PartnerReadService;
    write: PartnerWriteService;
    links: PartnerLinkService;
    counterparty: (name: string) => Promise<number>;
    reset: () => Promise<void>;
}

export async function createPartnerFixture(tag: string): Promise<PartnerFixture> {
    const { schema, extra } = testSchemaOptions(tag);
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    await bootstrap.query('SELECT pg_advisory_lock(470001)');
    await bootstrap.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
    await bootstrap.query('SELECT pg_advisory_unlock(470001)');
    await bootstrap.destroy();
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "administrator" ("id" integer PRIMARY KEY, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '');
         CREATE TABLE "price_type" ("id" serial PRIMARY KEY, "code" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true);
         CREATE SEQUENCE "partner_test_number"`,
    );
    const connection = createTestConnection(dataSource);
    const state: PartnerFixture['state'] = { priceTypeAllowed: true, scope: { kind: 'all' } };
    const accessScope = { resolvePartnerScope: async () => state.scope } as never;
    const administrators = {
        findOneByUserId: async () => ({ id: state.scope.administratorId ?? 1 }),
    } as never;
    const scopes = new PartnerScopeService(accessScope, administrators);
    const numbering = {
        next: async () => {
            const [{ n }] = await dataSource.query(`SELECT nextval('partner_test_number') AS n`);
            return `1${String(n).padStart(7, '0')}`;
        },
    } as never;
    const counterparties = {
        findOneVisible: async (_ctx: unknown, id: number) =>
            dataSource.getRepository(Counterparty).findOneBy({ id }),
    } as unknown as CounterpartyService;
    const priceTypes = {
        assertCodeAllowed: async () => {
            if (!state.priceTypeAllowed) throw new ForbiddenError();
        },
    } as never;
    const ctx = { ...testRequestContext, activeUserId: 1 } as RequestContext;
    let sequence = 0;
    const links = new PartnerLinkService(connection, scopes, counterparties);
    return {
        schema,
        dataSource,
        ctx,
        state,
        read: new PartnerReadService(connection, scopes, priceTypes),
        write: new PartnerWriteService(connection, numbering, scopes, links, counterparties),
        links,
        counterparty: async name => {
            sequence += 1;
            const saved = await dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: `cp-${sequence}`,
                    legalName: name,
                    shortName: name,
                    inn: `77000000${sequence}`,
                } as never),
            );
            return saved.id as number;
        },
        reset: async () => {
            state.scope = { kind: 'all' };
            state.priceTypeAllowed = true;
            await dataSource.query(
                'TRUNCATE "partner_counterparty", "partner", "counterparty" RESTART IDENTITY',
            );
        },
    };
}
