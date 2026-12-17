import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department } from '@mivend/plugin-access-control';
import { ChangeJournalEntry, ChangeJournalSubscriber } from '@mivend/plugin-change-journal';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import {
    Partner,
    PartnerCounterparty,
    PartnerOwnerAssignment,
    StaffPosition,
    StaffPositionHolder,
} from '@mivend/plugin-partners';
import {
    createTestSchema,
    installPartnerMemberMirror,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    PRODUCT_MANUFACTURER_COLUMN,
} from 'shared';

import { SalesChannel } from '../../entities/sales-channel.entity';
import { TerritoryControl } from '../../entities/territory-control.entity';
import { Territory } from '../../entities/territory.entity';
import { PartnerTerritoryBackfillLog } from '../../entities/partner-territory-backfill-log.entity';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import { TerritoryProductRule } from '../../entities/territory-product-rule.entity';
import { TerritoryProductRange } from '../../entities/territory-product-range.entity';
import { TerritoryProductControlRule } from '../../entities/territory-product-control-rule.entity';
import { TerritoryProductControlRange } from '../../entities/territory-product-control-range.entity';
import { TerritoryCounterpartyProduct } from '../../entities/territory-counterparty-product.entity';
import { TerritoryRangeChange } from '../../entities/territory-range-change.entity';
import { TerritoryProductViolation } from '../../entities/territory-product-violation.entity';
import { TerritoryRangeGainApplication } from '../../entities/territory-range-gain-application.entity';
import { TerritoryProductControlRefresh } from '../../entities/territory-product-control-refresh.entity';
import { TerritoryProductSize } from '../../entities/territory-product-size.entity';
import { ProductScope } from '../../entities/product-scope.entity';
import { ProductScopeVersion } from '../../entities/product-scope-version.entity';

const ENTITIES = [
    SalesChannel,
    TerritoryControl,
    CounterpartyGroupErp,
    Territory,
    TerritoryMember,
    PartnerTerritoryMember,
    PartnerTerritoryBackfillLog,
    Partner,
    PartnerCounterparty,
    PartnerOwnerAssignment,
    StaffPosition,
    StaffPositionHolder,
    TerritoryAssignee,
    TerritoryTransferRequest,
    TerritoryProductRule,
    TerritoryProductRange,
    TerritoryProductControlRule,
    TerritoryProductControlRange,
    TerritoryCounterpartyProduct,
    TerritoryRangeChange,
    TerritoryProductViolation,
    TerritoryRangeGainApplication,
    TerritoryProductControlRefresh,
    TerritoryProductSize,
    ProductScope,
    ProductScopeVersion,
    Counterparty,
    Department,
    ChangeJournalEntry,
];

const PRODUCT_TABLES_SQL = `
CREATE TABLE "product" ("id" serial PRIMARY KEY, "deletedAt" timestamp, "enabled" boolean NOT NULL DEFAULT true, "${PRODUCT_MANUFACTURER_COLUMN}" integer, "customFieldsExternalid" varchar);
CREATE TABLE "manufacturer" ("id" serial PRIMARY KEY, "externalId" varchar NOT NULL, "name" varchar, "isActive" boolean NOT NULL DEFAULT true);
CREATE TABLE "product_translation" ("id" serial PRIMARY KEY, "baseId" integer NOT NULL, "name" varchar NOT NULL);
CREATE TABLE "product_variant" ("id" serial PRIMARY KEY, "productId" integer NOT NULL, "deletedAt" timestamp);
CREATE TABLE "collection_product_variants_product_variant" ("collectionId" integer NOT NULL, "productVariantId" integer NOT NULL);
CREATE TABLE "product_facet_values_facet_value" ("productId" integer NOT NULL, "facetValueId" integer NOT NULL);
CREATE TABLE "product_variant_facet_values_facet_value" ("productVariantId" integer NOT NULL, "facetValueId" integer NOT NULL);
CREATE TABLE "erp_property" ("id" serial PRIMARY KEY, "entityId" varchar NOT NULL, "name" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true);
CREATE TABLE "erp_property_typed_value" ("id" serial PRIMARY KEY, "ownerId" varchar NOT NULL, "propertyId" varchar NOT NULL, "kind" varchar NOT NULL, "valueKey" varchar NOT NULL, "textValue" text, "numberValue" numeric, "boolValue" boolean);
CREATE TABLE "sales_plan" ("id" serial PRIMARY KEY, "territoryId" integer);`;

async function installExtension(): Promise<void> {
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    const runner = bootstrap.createQueryRunner();
    try {
        await runner.query('SELECT pg_advisory_lock(446001)');
        await runner.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
        await runner.query('SELECT pg_advisory_unlock(446001)');
    } finally {
        await runner.release();
        await bootstrap.destroy();
    }
}

export async function createFixtureDatabase(
    tag: string,
    journal: boolean,
    mirror: boolean,
): Promise<{ schema: string; dataSource: DataSource }> {
    const { schema, extra } = testSchemaOptions(tag);
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    await installExtension();
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        subscribers: journal ? [ChangeJournalSubscriber] : [],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "administrator" ("id" integer PRIMARY KEY, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '', "deletedAt" timestamp, "customFieldsErpid" varchar(255));
         CREATE TABLE "employee_manager" ("id" serial PRIMARY KEY, "erpId" varchar NOT NULL, "managerErpIds" varchar[] NOT NULL DEFAULT '{}', "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false, "absenceReason" varchar)`,
    );
    await dataSource.query(PRODUCT_TABLES_SQL);
    if (mirror) await installPartnerMemberMirror(dataSource);
    return { schema, dataSource };
}
