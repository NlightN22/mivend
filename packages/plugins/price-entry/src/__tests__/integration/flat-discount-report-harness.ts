import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { TestRecipient, TestSetup } from './discount-setup-harness';

const at = (days: number): Date => new Date(Date.now() + days * 24 * 3600 * 1000);

@Entity('counterparty')
export class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', default: '' }) legalName!: string;
    @Column({ type: 'varchar', default: '' }) shortName!: string;
    @Column({ type: 'varchar', default: '' }) erpGroupLabel!: string;
}

@Entity('partner')
export class TestPartner {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'int', nullable: true }) retiredIntoPartnerId!: number | null;
}

@Entity('partner_counterparty')
export class TestLink {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'date' }) validFrom!: string;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('order')
export class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'timestamp', nullable: true }) orderPlacedAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) customFieldsCounterpartyid!: string | null;
    @Column({ type: 'int', nullable: true }) customerId!: number | null;
}

@Entity('customer')
export class TestCustomer {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) customFieldsCounterpartyid!: string | null;
}

export interface Seed {
    number: string;
    recipients: string[];
    percent?: number;
    conditionName?: string;
    conditionNumber?: number | null;
    validFrom?: Date;
    validTo?: Date | null;
    active?: boolean;
    priceTypeErpId?: string | null;
}

export async function seedSetup(dataSource: DataSource, seed: Seed): Promise<void> {
    const row = await dataSource.getRepository(TestSetup).save({
        erpId: `erp-${seed.number}`,
        documentNumber: seed.number,
        percent: seed.percent ?? 5,
        conditionName: seed.conditionName ?? '',
        conditionNumber: seed.conditionNumber ?? null,
        validFrom: seed.validFrom ?? at(-30),
        validTo: seed.validTo ?? null,
        active: seed.active ?? true,
        priceTypeErpId: seed.priceTypeErpId ?? null,
        sourceVersion: 'v1',
        contentHash: 'h',
    });
    for (const erpId of seed.recipients) {
        await dataSource
            .getRepository(TestRecipient)
            .save({ setupId: row.id, counterpartyErpId: erpId, contractErpId: '' });
    }
}
