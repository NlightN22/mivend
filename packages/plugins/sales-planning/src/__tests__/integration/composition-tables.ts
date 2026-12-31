import { SalesPlanCompanyAssignment } from '../../entities/sales-plan-company-assignment.entity';
import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { DataSource } from 'typeorm';
import {
    Partner,
    PartnerCounterparty,
    PartnerOwnerAssignment,
    StaffPosition,
} from '@mivend/plugin-partners';
import {
    ContactPerson,
    Counterparty,
    CounterpartyGroupErp,
    TradingPoint,
} from '@mivend/plugin-counterparty';
import {
    SalesChannel,
    Territory,
    TerritoryMember,
    PartnerTerritoryMember,
    TerritoryAssignee,
    TerritoryProductRule,
    ProductScope,
    ProductScopeVersion,
    TerritoryProductRange,
    TerritoryCounterpartyProduct,
    TerritoryRangeChange,
    TerritoryTransferRequest,
} from '@mivend/plugin-territories';
import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanVersionRange } from '../../entities/sales-plan-version-range.entity';
import { SalesPlanVersionRule } from '../../entities/sales-plan-version-rule.entity';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { testDataSourceConnectionOptions, PRODUCT_MANUFACTURER_COLUMN } from 'shared';

export const ENTITIES = [
    SalesPlanCancellation,
    SalesPlanRangeDismissal,
    SalesChannel,
    Territory,
    TerritoryMember,
    PartnerTerritoryMember,
    Partner,
    PartnerCounterparty,
    PartnerOwnerAssignment,
    StaffPosition,
    TerritoryAssignee,
    TerritoryProductRule,
    ProductScope,
    ProductScopeVersion,
    TerritoryProductRange,
    TerritoryCounterpartyProduct,
    TerritoryRangeChange,
    TerritoryTransferRequest,
    Counterparty,
    CounterpartyGroupErp,
    TradingPoint,
    ContactPerson,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanCompanyAssignment,
    SalesPlanVersion,
    SalesPlanVersionRange,
    SalesPlanVersionRule,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesPlanPart,
    SalesSliceSet,
    SalesSliceSetMember,
    SalesSliceSetRule,
];

// The catalogue and people tables the territory writers read, without their Vendure entities.
export const TABLES_SQL = `
CREATE TABLE "administrator" ("id" integer PRIMARY KEY, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '', "deletedAt" timestamp, "customFieldsErpid" varchar(255));
CREATE TABLE "department" ("id" serial PRIMARY KEY, "erpId" varchar NOT NULL, "name" varchar);
CREATE TABLE "product" ("id" serial PRIMARY KEY, "deletedAt" timestamp, "enabled" boolean NOT NULL DEFAULT true, "${PRODUCT_MANUFACTURER_COLUMN}" integer, "customFieldsExternalid" varchar);
CREATE TABLE "product_translation" ("id" serial PRIMARY KEY, "baseId" integer NOT NULL, "name" varchar NOT NULL, "languageCode" varchar NOT NULL DEFAULT 'en');
CREATE TABLE "product_variant" ("id" serial PRIMARY KEY, "productId" integer NOT NULL, "deletedAt" timestamp, "sku" varchar);
CREATE TABLE "collection_product_variants_product_variant" ("collectionId" integer NOT NULL, "productVariantId" integer NOT NULL);
CREATE TABLE "product_facet_values_facet_value" ("productId" integer NOT NULL, "facetValueId" integer NOT NULL);
CREATE TABLE "product_variant_facet_values_facet_value" ("productVariantId" integer NOT NULL, "facetValueId" integer NOT NULL);
CREATE TABLE "erp_property" ("id" serial PRIMARY KEY, "entityId" varchar NOT NULL, "name" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true);
CREATE TABLE "erp_property_typed_value" ("id" serial PRIMARY KEY, "ownerId" varchar NOT NULL, "propertyId" varchar NOT NULL, "kind" varchar NOT NULL, "valueKey" varchar NOT NULL, "textValue" text, "numberValue" numeric, "boolValue" boolean)`;

export async function installExtension(): Promise<void> {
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
