import type { DataSource } from 'typeorm';

const tablesSql = (schema: string, counterpartyIdType: string): string => `
    CREATE TABLE IF NOT EXISTS ${schema}partner (id serial PRIMARY KEY, "priceTypeId" int);
    CREATE TABLE IF NOT EXISTS ${schema}partner_counterparty (id serial PRIMARY KEY, "partnerId" int, "counterpartyId" ${counterpartyIdType}, "validFrom" date, "validTo" date);
    CREATE TABLE IF NOT EXISTS ${schema}staff_position (id serial PRIMARY KEY, "administratorId" varchar);
    CREATE TABLE IF NOT EXISTS ${schema}partner_owner_assignment (id serial PRIMARY KEY, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date);
    CREATE TABLE IF NOT EXISTS ${schema}territory (id serial PRIMARY KEY, "headAdministratorId" varchar);
    CREATE TABLE IF NOT EXISTS ${schema}territory_assignee (id serial PRIMARY KEY, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date);
    CREATE TABLE IF NOT EXISTS ${schema}partner_territory_member (id serial PRIMARY KEY, "partnerId" int, "territoryId" int, kind varchar, "channelId" int, "validFrom" date, "validTo" date);`;

// Empty tables in "public" (every test schema's search_path ends there): the counterparty scope reads them for the partner owner.
export const PARTNER_OWNER_STUB_TABLES_SQL = tablesSql('public.', 'bigint');

// The same tables in the test's own schema, shadowing the stubs, for a test that seeds rows or keeps non-integer counterparty ids.
export async function createPartnerOwnerTables(
    dataSource: DataSource,
    counterpartyIdType = 'int',
): Promise<void> {
    await dataSource.query(tablesSql('', counterpartyIdType));
}
