import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    PRODUCT_MANUFACTURER_COLUMN,
    type QueryCounter,
    queryCountingLogger,
} from 'shared';

import { ScopeEvaluationService } from '../../scope-evaluation.service';
import { RebateApprovalService, RebateProgramApprovalService } from '@mivend/plugin-rebate';

import { DocumentScopeOwnerService } from '@mivend/plugin-price-entry';

import { ScopeOwnerLock, type ScopeOwnerRef } from '../../scope-owner-lock';
import { ScopeFreezeService } from '../../scope-freeze.service';
import { ScopeOptionsService } from '../../scope-options';
import { ScopeVisibility } from '../../scope-visibility';
import { ScopePreviewService } from '../../scope-preview.service';
import { ScopeSaveService } from '../../scope-save.service';
import { ScopeSavedEvaluationService } from '../../scope-saved-evaluation.service';
import { SliceCatalogService } from '../../slice-catalog.service';
import { SliceFreshnessService } from '../../slice-freshness.service';
import type { CriterionNode, GroupNode } from '../../types';

const TABLES = `
CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, uuid uuid, status varchar);
CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "commitmentTerms" jsonb, growth jsonb, assortment jsonb, metric varchar, uuid uuid, status varchar);
CREATE TABLE counterparty_group_erp ("erpId" varchar, "parentId" varchar, name varchar);
CREATE TABLE counterparty (id serial primary key, "erpId" varchar, "shortName" varchar, "erpGroupLabel" varchar,
  "branchId" varchar, "priceType" varchar default 'retail', "managerErpId" varchar, "regionId" varchar,
  "isActive" boolean default true, "creditLimit" bigint default 0);
CREATE TABLE partner_territory_member (id serial primary key, uuid uuid default gen_random_uuid(), "partnerId" int, "territoryId" int, "channelId" int, kind varchar default 'primary', "validFrom" date default '2020-01-01', "validTo" date);
CREATE TABLE contract (id serial primary key, "counterpartyId" varchar);
CREATE TABLE contract_commitment (id serial primary key, "contractId" int, "isActive" boolean default true);
CREATE TABLE contract_commitment_fact (id serial primary key, "commitmentId" int, unreachable boolean, "updatedAt" timestamp default now());
CREATE TABLE partner (id serial primary key, name varchar, status varchar default 'active');
CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date default '2020-01-01', "validTo" date);
CREATE TABLE product (id serial primary key, "deletedAt" timestamp, "${PRODUCT_MANUFACTURER_COLUMN}" int);
CREATE TABLE product_translation (id serial primary key, "baseId" int, name varchar);
CREATE TABLE product_variant (id serial primary key, "productId" int, "deletedAt" timestamp);
CREATE TABLE collection_product_variants_product_variant ("collectionId" int, "productVariantId" int);
CREATE TABLE "order" (id serial primary key, code varchar, "subTotalWithTax" bigint);
CREATE TABLE scope_slice (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
  key varchar not null unique, "nameKey" varchar not null, subject varchar not null, context varchar not null,
  "valueType" varchar not null, unit varchar, operators text[] not null, source varchar not null, access varchar,
  freshness varchar not null, "freshnessMaxAgeHours" int, "missingMeaning" varchar not null,
  "definitionVersion" int not null default 1, "definitionHash" varchar not null, "isActive" boolean not null default true);
CREATE TABLE scope_slice_version (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
  "sliceKey" varchar not null, "definitionVersion" int not null, definition jsonb not null, unique ("sliceKey", "definitionVersion"));
CREATE TABLE applicability_scope (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
  uuid uuid not null unique, "ownerType" varchar not null, "ownerUuid" uuid not null, purpose varchar not null default 'main',
  "subjectType" varchar not null, mode varchar not null default 'dynamic', "frozenAt" timestamp, "frozenFromVersion" int,
  version int not null default 1, "createdByUserId" int, unique ("ownerType", "ownerUuid", purpose));
CREATE TABLE scope_group (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
  "scopeId" int not null, "parentId" int, operator varchar not null, sort int not null default 0);
CREATE TABLE scope_criterion (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
  "scopeId" int not null, "groupId" int not null, "sliceKey" varchar not null, "sliceVersion" int not null default 1,
  operator varchar not null, "valueJson" jsonb, exclude boolean not null default false, sort int not null default 0);
CREATE TABLE scope_frozen_member (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
  "scopeId" int not null, "subjectId" int not null, unique ("scopeId", "subjectId"));
CREATE TABLE scope_history (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
  "scopeId" int not null, version int not null, event varchar not null, snapshot jsonb not null, "byUserId" int,
  unique ("scopeId", version, event));
`;

export const crit = (
    sliceKey: string,
    operator: string,
    value: unknown,
    exclude = false,
): CriterionNode => ({ sliceKey, operator, value, exclude });

export const tree = (
    criteria: CriterionNode[],
    operator: 'AND' | 'OR' = 'AND',
    groups: GroupNode[] = [],
): GroupNode => ({ operator, criteria, groups });

const NAMED_RIGHTS = ['ReadCounterpartyCredit', 'ReadCounterparty', 'ReadPartners', 'ReadOrder'];

export const ctxWith = (permissions: string[] = NAMED_RIGHTS): RequestContext =>
    ({
        activeUserId: 1,
        userHasPermissions: (wanted: string[]) => wanted.every(p => permissions.includes(p)),
    }) as unknown as RequestContext;

// The portal's own rules are replaced by the ids a test lets the caller see; null sees everything.
export interface Seen {
    counterparties: number[] | null;
    partners: string[] | null;
}

export interface ScopeDb {
    seen: Seen;
    options: ScopeOptionsService;
    db: DataSource;
    connection: TransactionalConnection;
    catalog: SliceCatalogService;
    preview: ScopePreviewService;
    saver: ScopeSaveService;
    freezer: ScopeFreezeService;
    saved: ScopeSavedEvaluationService;
    close: () => Promise<void>;
}

// `test-rule` stands for an owner that never closes, so store tests need no document behind it.
class TestOwnerLock extends ScopeOwnerLock {
    override hold<T>(
        ctx: RequestContext,
        owner: ScopeOwnerRef,
        work: (txCtx: RequestContext, editable: boolean) => Promise<T>,
    ): Promise<T> {
        return owner.ownerType === 'test-rule' ? work(ctx, true) : super.hold(ctx, owner, work);
    }
}

export async function openScopeDb(tag: string, counter?: QueryCounter): Promise<ScopeDb> {
    const { schema, extra } = testSchemaOptions(tag);
    await createTestSchema(schema);
    const db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        ...(counter ? { logger: queryCountingLogger(counter), logging: ['query'] as const } : {}),
    });
    await db.initialize();
    await db.query(TABLES);
    const connection = createTestConnection(db);
    const freshness = new SliceFreshnessService(connection);
    const evaluation = new ScopeEvaluationService(connection);
    const catalog = new SliceCatalogService(connection);
    await catalog.sync(ctxWith());
    const owners = new TestOwnerLock(
        new RebateProgramApprovalService(
            connection,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        ),
        new DocumentScopeOwnerService(connection, {
            getActorAdministrator: async () => ({ id: '1', name: 'Manager' }),
        } as never),
        new RebateApprovalService(
            connection,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        ),
    );
    const seen: Seen = { counterparties: null, partners: null };
    const visibility = new ScopeVisibility(
        {
            visibleIdsSql: async () =>
                seen.counterparties && {
                    sql: 'SELECT v.id::text FROM counterparty v WHERE v.id IN (:...seenIds)',
                    params: { seenIds: seen.counterparties },
                },
        } as never,
        {
            resolve: async () => ({
                all: seen.partners === null,
                administratorIds: seen.partners ?? [],
            }),
        } as never,
        { visibleOrderPredicate: async () => null } as never,
    );
    return {
        db,
        connection,
        catalog,
        seen,
        options: new ScopeOptionsService(connection, visibility, {} as never),
        preview: new ScopePreviewService(connection, freshness, evaluation, visibility),
        saver: new ScopeSaveService(connection, catalog, owners),
        freezer: new ScopeFreezeService(connection, freshness, owners),
        saved: new ScopeSavedEvaluationService(
            connection,
            evaluation,
            freshness,
            catalog,
            visibility,
        ),
        close: async (): Promise<void> => {
            await db.destroy();
            await dropTestSchema(schema);
        },
    };
}

// Groups G1 > G2, G3 apart; five counterparties, two partners, three products, two orders.
export async function seedBase(db: DataSource): Promise<void> {
    await db.query(`TRUNCATE counterparty_group_erp, counterparty, partner_territory_member, contract, contract_commitment,
        contract_commitment_fact, partner, partner_counterparty, product, product_translation, product_variant,
        collection_product_variants_product_variant, "order" RESTART IDENTITY`);
    await db.query(
        `INSERT INTO counterparty_group_erp VALUES ('G1', NULL), ('G2', 'G1'), ('G3', NULL)`,
    );
    await db.query(`INSERT INTO counterparty ("erpId", "shortName", "erpGroupLabel", "branchId", "priceType", "creditLimit", "isActive") VALUES
        ('e1', 'Alpha', 'G1', 'b1', 'wholesale', 1000, true),
        ('e2', 'Beta', 'G2', 'b1', 'retail', 50, true),
        ('e3', 'Gamma', 'G3', 'b2', 'retail', 0, true),
        ('e4', 'Delta', NULL, NULL, 'retail', 0, true),
        ('e5', 'Epsilon', 'G1', 'b3', 'retail', 0, false)`);
    await db.query(`INSERT INTO contract ("counterpartyId") VALUES ('1'), ('3')`);
    await db.query(`INSERT INTO contract_commitment ("contractId") VALUES (1), (2)`);
    await db.query(`INSERT INTO contract_commitment_fact ("commitmentId", unreachable, "updatedAt") VALUES
        (1, true, now()), (2, false, now())`);
    await db.query(`INSERT INTO partner (name) VALUES ('P1'), ('P2')`);
    await db.query(`INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validTo") VALUES
        (1, 1, NULL), (1, 2, NULL), (2, 3, NULL)`);
    await db.query(`INSERT INTO partner_territory_member ("partnerId", "territoryId", "channelId", "validTo") VALUES
        (1, 10, 1, NULL), (1, 11, 1, NULL), (2, 10, 1, '2026-01-01')`);
    await db.query(`INSERT INTO product ("deletedAt", "${PRODUCT_MANUFACTURER_COLUMN}") VALUES
        (NULL, 5), (NULL, 6), (now(), 5)`);
    await db.query(
        `INSERT INTO product_translation ("baseId", name) VALUES (1, 'Bolt M6'), (2, 'Nut'), (3, 'Old bolt')`,
    );
    await db.query(`INSERT INTO product_variant ("productId") VALUES (1), (2), (3)`);
    await db.query(
        `INSERT INTO collection_product_variants_product_variant VALUES (100, 1), (101, 2), (100, 3)`,
    );
    await db.query(
        `INSERT INTO "order" (code, "subTotalWithTax") VALUES ('o1', 5000), ('o2', 100)`,
    );
}
