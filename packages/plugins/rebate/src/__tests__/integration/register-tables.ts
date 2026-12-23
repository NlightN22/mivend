import type { DataSource } from 'typeorm';

export async function createRegisterTables(db: DataSource): Promise<void> {
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid,
        currency varchar, status varchar, "periodFrom" date, "periodTo" date, "settlementInterval" varchar, scale jsonb, "goalAmount" bigint,
        version int default 1, "goalPartnerCommitmentUuid" uuid, "goalSnapshotAmount" bigint)`);
    await db.query(
        `CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, id serial primary key, uuid uuid, number varchar, currency varchar)`,
    );
    await db.query(
        `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "partnerUuid" uuid)`,
    );
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint,  assortment jsonb,id serial primary key, "agreementUuid" uuid, kind varchar default 'accrual',
        "sliceTo" date, "factBase" bigint, "agreementVersion" int default 1, "amountAccrued" bigint default 0)`);
    await db.query(
        `CREATE TABLE administrator (id serial primary key, "firstName" varchar, "lastName" varchar)`,
    );
    await db.query(
        `CREATE TABLE staff_position (id serial primary key, "administratorId" varchar)`,
    );
    await db.query(
        `CREATE TABLE partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(
        `CREATE TABLE territory (id serial primary key, name varchar, "headAdministratorId" varchar)`,
    );
    await db.query(`CREATE TABLE manufacturer (id serial primary key, name varchar)`);
    await db.query(
        `CREATE TABLE applicability_scope (id serial primary key, "ownerType" varchar, "ownerUuid" uuid, purpose varchar)`,
    );
    await db.query(`CREATE TABLE scope_criterion (id serial primary key, "scopeId" int, "sliceKey" varchar,
        operator varchar, "valueJson" jsonb, exclude boolean default false)`);
    await db.query(
        `CREATE TABLE territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE partner_territory_member (id serial primary key, "territoryId" int, "partnerId" int, "channelId" int,
        kind varchar, "validFrom" date, "validTo" date)`);
    await db.query(
        `CREATE TABLE rebate_settlement_adjustment (id serial primary key, uuid uuid, "settlementUuid" uuid, amount bigint, reason varchar, "createdAt" timestamp default now())`,
    );
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid, number varchar, "agreementUuid" uuid,
        "periodFrom" date, "periodTo" date, amount bigint, "adjustmentAmount" bigint default 0, status varchar default 'created', "revision" int default 0, "reviewNote" varchar, "reviewedAt" timestamp, "erpTransferStatus" varchar default 'not_sent',
        "agreementVersion" int default 1, "programUuid" uuid, "factBase" bigint default 0, "ratePercent" numeric default 0, "settledBefore" bigint default 0,
        "erpId" varchar, "erpTransferNote" varchar, "correctsSettlementUuid" uuid,
        kind varchar not null default 'regular', "recalculationVersion" int not null default 0)`);
    await db.query(
        `CREATE TABLE rebate_settlement_line (id serial primary key, "settlementUuid" uuid, "documentId" varchar)`,
    );
}
