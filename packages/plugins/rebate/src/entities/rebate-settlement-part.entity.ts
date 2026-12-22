import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

const money = { to: (v: number) => v, from: (v: string) => Number(v) };

// The ERP document of one organization when a settlement covers several; the uuid is derived from the settlement and the organization.
@Entity('rebate_settlement_part')
@Index('IDX_rebate_settlement_part_org', ['settlementUuid', 'organizationId'], { unique: true })
export class RebateSettlementPart extends UuidEntity {
    constructor(input?: DeepPartial<RebateSettlementPart>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    settlementUuid!: string;

    @Column({ type: 'varchar' })
    organizationId!: string;

    // `<settlement number>-NN`, NN in the order of the organization ids.
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'bigint', transformer: money })
    amount!: number;

    @Column({ type: 'varchar', default: 'not_sent' })
    erpTransferStatus!: string;

    @Column({ type: 'varchar', nullable: true })
    erpId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    erpTransferNote!: string | null;
}
