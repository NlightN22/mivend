import type { DataSource } from 'typeorm';
import {
    Column,
    CreateDateColumn,
    Entity,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';

// Hand-rolled contract table: the real entity's search-key column needs the Vendure bootstrap.
export
@Entity('contract')
class TestContract {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true, unique: true }) erpId!: string | null;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar', unique: true }) number!: string;
    @Column({ type: 'int', default: 0 }) version!: number;
    @Column({ type: 'date', nullable: true }) contractDate!: string | null;
    @Column({ type: 'date', nullable: true }) validFrom!: string | null;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
    @Column({ type: 'varchar', nullable: true }) settlementMode!: string | null;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar' }) organizationId!: string;
    @Column({ type: 'varchar' }) priceTypeId!: string;
    @Column({ type: 'varchar', nullable: true }) creditLimit!: string | null;
    @Column({ type: 'varchar', nullable: true }) effectiveCreditLimit!: string | null;
    @Column({ type: 'varchar', nullable: true }) currency!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', nullable: true }) controlledIndividually!: boolean | null;
    @Column({ type: 'int', nullable: true }) debtDaysLimit!: number | null;
    @Column({ type: 'int', nullable: true }) creditChangeVersion!: number | null;
    @Column({ type: 'varchar', nullable: true }) intendedCreditLimit!: string | null;
    @Column({ type: 'int', nullable: true }) intendedDebtDaysLimit!: number | null;
    @Column({ type: 'int', nullable: true }) intendedVersion!: number | null;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
    @Column({ type: 'varchar' }) contractKind!: string;
    @Column({ type: 'varchar', nullable: true }) paymentKind!: string | null;
    @Column({ type: 'int', nullable: true }) paymentDelayDays!: number | null;
    @Column({ type: 'varchar' }) contractType!: string;
    @Column({ type: 'boolean', nullable: true }) isCustomerContract!: boolean | null;
    @Column({ type: 'boolean', default: false }) autoRenewal!: boolean;
    @Column({ type: 'int', nullable: true }) renewalNoticeDays!: number | null;
    @Column({ type: 'bigint', nullable: true }) equipmentValueMinor!: string | null;
    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true })
    equipmentWriteOffPercent!: string | null;
    @Column({ type: 'text', nullable: true }) signerName!: string | null;
    @Column({ type: 'text', nullable: true }) signerBasis!: string | null;
    @Column({ type: 'varchar', nullable: true }) signingChannel!: string | null;
    @Column({ type: 'date', nullable: true }) signedOn!: string | null;
    @Column({ type: 'varchar', nullable: true }) templateVersion!: string | null;
    @Column({ type: 'text', nullable: true }) terminationReason!: string | null;
    @Column({ type: 'date', nullable: true }) terminatedOn!: string | null;
    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true }) vatRatePercent!:
        | string
        | null;
    @Column({ type: 'text', nullable: true }) deliveryTerms!: string | null;
    @Column({ type: 'varchar', nullable: true }) noticeEmail!: string | null;
    @Column({ type: 'varchar', nullable: true }) brandManufacturerId!: string | null;
    @Column({ type: 'date', nullable: true }) finishedOn!: string | null;
    @Column({ type: 'text', array: true, nullable: true }) closeBlockers!: string[] | null;
}

@Entity('contract_amendment')
export class TestContractAmendment {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @UpdateDateColumn() updatedAt!: Date;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar', unique: true }) number!: string;
    @Column({ type: 'int' }) contractId!: number;
    @Column({ type: 'date' }) effectiveFrom!: string;
    @Column({ type: 'varchar' }) type!: string;
    @Column({ type: 'jsonb' }) beforeValues!: Record<string, unknown>;
    @Column({ type: 'jsonb' }) afterValues!: Record<string, unknown>;
    @Column({ type: 'varchar', length: 1000, nullable: true }) reason!: string | null;
    @Column({ type: 'uuid', nullable: true }) batchUuid!: string | null;
    @Column({ type: 'varchar', nullable: true }) createdByAdministratorId!: string | null;
}

@Entity('contract_type_setting')
export class TestContractTypeSetting {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'boolean', default: false }) nonCredit!: boolean;
    @Column({ type: 'boolean', default: true }) autoRenewalAllowed!: boolean;
}

export async function createPriceTypeTables(dataSource: DataSource): Promise<void> {
    await dataSource.query(`
        CREATE TABLE price_type (id serial PRIMARY KEY, code varchar, "externalId" varchar, "isActive" boolean);
        CREATE TABLE partner (id serial PRIMARY KEY, "priceTypeId" int);
        CREATE TABLE partner_counterparty (id serial PRIMARY KEY, "partnerId" int, "counterpartyId" int, "validTo" date);
        CREATE TABLE customer (id serial PRIMARY KEY, "customFieldsCounterpartyid" varchar);
        CREATE TABLE customer_price_type (id serial PRIMARY KEY, "customerId" varchar, "priceTypeId" int);
        CREATE TABLE IF NOT EXISTS counterparty (id int PRIMARY KEY, "branchId" varchar, "isActive" boolean DEFAULT true);
        CREATE TABLE branch_settings (id serial PRIMARY KEY, "branchId" varchar, "defaultPriceTypeId" varchar);
        CREATE TABLE global_settings (id serial PRIMARY KEY, "customFieldsDefaultbranchid" varchar);
        INSERT INTO price_type (code, "externalId", "isActive") VALUES ('optovaya', 'pt-1', true);
        INSERT INTO branch_settings ("branchId", "defaultPriceTypeId") VALUES ('b1', '1');
        INSERT INTO global_settings ("customFieldsDefaultbranchid") VALUES ('b1');
    `);
}
