import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TransferCounterparty, TransferStatus } from '../transfer-types';

// Moves counterparties between two territories of one channel; the approval id is the external service's id of the request.
@Entity()
@Index('IDX_territory_transfer_request_number', ['number'], { unique: true })
@Index('IDX_territory_transfer_request_from', ['fromTerritoryId'])
@Index('IDX_territory_transfer_request_to', ['toTerritoryId'])
export class TerritoryTransferRequest extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryTransferRequest>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int' })
    fromTerritoryId!: number;

    @Column({ type: 'int' })
    toTerritoryId!: number;

    @Column({ type: 'int' })
    channelId!: number;

    @Column({ type: 'jsonb' })
    counterparties!: TransferCounterparty[];

    @Column({ type: 'text' })
    reason!: string;

    @Column({ type: 'date' })
    effectiveDate!: string;

    @Column({ type: 'varchar', default: 'draft' })
    status!: TransferStatus;

    @Column({ type: 'boolean', default: true })
    requiresApproval!: boolean;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'varchar' })
    initiatorAdministratorId!: string;

    @Column({ type: 'varchar', nullable: true })
    initiatorErpId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    receivingHeadAdministratorId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    receivingHeadErpId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

    @Column({ type: 'text', nullable: true })
    statusReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    decidedAt!: Date | null;
}
