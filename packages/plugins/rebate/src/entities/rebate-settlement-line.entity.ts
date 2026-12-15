import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

const money = { to: (v: number) => v, from: (v: string) => Number(v) };

// One ERP document and product of a settlement; the rebate amounts of the lines add up to the payable amount.
@Entity('rebate_settlement_line')
@Index('IDX_rebate_settlement_line_key', ['settlementUuid', 'documentId', 'productErpId'], {
    unique: true,
})
export class RebateSettlementLine extends VendureEntity {
    constructor(input?: DeepPartial<RebateSettlementLine>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    settlementUuid!: string;

    @Column({ type: 'varchar' })
    documentId!: string;

    // 'sale' or, in a recovery, 'return'.
    @Column({ type: 'varchar' })
    documentType!: string;

    @Column({ type: 'date' })
    documentDate!: string;

    @Column({ type: 'varchar', nullable: true })
    documentNumber!: string | null;

    // The realization a return names.
    @Column({ type: 'varchar', nullable: true })
    baseDocumentId!: string | null;

    @Column({ type: 'varchar' })
    productErpId!: string;

    @Column({ type: 'numeric', precision: 18, scale: 3, nullable: true })
    quantity!: string | null;

    @Column({ type: 'bigint', transformer: money })
    baseAmount!: number;

    @Column({ type: 'bigint', transformer: money })
    rebateAmount!: number;
}
