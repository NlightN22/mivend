import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import type { NumberingService } from '@mivend/plugin-numbering';

@Entity('counterparty_group_erp')
export class TestGroup {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', nullable: true }) parentId!: string | null;
}

@Entity('discount_registry_entry')
export class TestRegistryEntry {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar', default: '1000000000' }) number!: string;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
    @Column({ type: 'varchar', nullable: true }) discountRuleId!: string | null;
    @Column({ type: 'varchar', nullable: true }) grantRequestId!: string | null;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'varchar' }) priceTypeCode!: string;
    @Column({ type: 'varchar', nullable: true }) facetCode!: string | null;
    @Column({ type: 'varchar', nullable: true }) facetValueCode!: string | null;
    @Column({ type: 'int' }) percent!: number;
    @Column({ type: 'timestamp' }) validFrom!: Date;
    @Column({ type: 'timestamp' }) validTo!: Date;
    @Column({ type: 'timestamp', nullable: true }) frozenAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) justification!: string | null;
    @Column({ type: 'simple-json', nullable: true }) counterpartyIds!: string[] | null;
    @Column({ type: 'varchar', nullable: true }) customerNamesForSearch!: string | null;
    @Column({ type: 'varchar', nullable: true }) title!: string | null;
    @Column({ type: 'int', nullable: true }) contractCommitmentId!: number | null;
    @Column({ type: 'varchar', nullable: true }) contractNumber!: string | null;
    @Column({ type: 'varchar', nullable: true }) commitmentNumber!: string | null;
    @Column({ type: 'varchar', nullable: true }) commitmentExceptionReason!: string | null;
    @Column({ type: 'boolean', default: false }) allowsBelowFloor!: boolean;
    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true }) fundingOwnPercent!:
        | string
        | null;
    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true }) fundingSupplierPercent!:
        | string
        | null;
    @Column({ type: 'varchar', nullable: true }) ruleErpId!: string | null;
    @Column({ type: 'boolean', default: false }) publishedToClient!: boolean;
    @Column({ type: 'timestamp', nullable: true }) stoppedAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) stopReason!: string | null;
    @Column({ type: 'varchar', nullable: true }) stoppedByName!: string | null;
    @Column({ type: 'varchar', nullable: true }) initiatorAdministratorId!: string | null;
    @Column({ type: 'varchar', nullable: true }) initiatorName!: string | null;
    @Column({ type: 'text', array: true, nullable: true }) partnerIds!: string[] | null;
    @Column({ type: 'varchar', nullable: true }) partnerNames!: string | null;
    @Column({ type: 'varchar', default: 'additional-discount' }) benefitType!: string;
    @Column({ type: 'jsonb', nullable: true }) ladder!: object | null;
    @Column({ type: 'int', nullable: true }) fixedPrice!: number | null;
    @Column({ type: 'varchar', nullable: true }) currencyCode!: string | null;
    @Column({ type: 'jsonb', nullable: true }) productIds!: string[] | null;
    @Column({ type: 'jsonb', nullable: true }) template!: object | null;
}

@Entity('counterparty')
export class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'varchar', default: '' }) erpGroupLabel!: string;
    @Column({ type: 'varchar', default: '' }) legalName!: string;
}

@Entity('partner')
export class TestPartner {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'int', nullable: true }) retiredIntoPartnerId!: number | null;
}

@Entity('partner_counterparty')
export class TestPartnerCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'date' }) validFrom!: string;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

const TEST_ENTITIES: Record<string, unknown> = {
    DiscountRegistryEntry: TestRegistryEntry,
    Counterparty: TestCounterparty,
    Partner: TestPartner,
    PartnerCounterparty: TestPartnerCounterparty,
};

export function mapEntity(base: TransactionalConnection): TransactionalConnection {
    return {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (ctx: never, entity: unknown) =>
            base.getRepository(
                ctx,
                (TEST_ENTITIES[(entity as { name?: string }).name ?? ''] ?? entity) as never,
            ),
    } as unknown as TransactionalConnection;
}

export function sequentialNumbering(): NumberingService {
    let n = 1000000000;
    return { next: async () => String(++n) } as unknown as NumberingService;
}
