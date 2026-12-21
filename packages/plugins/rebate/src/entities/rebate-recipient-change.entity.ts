import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type RecipientChangeStatus = 'approval' | 'approved' | 'rejected';

// A new recipient of a filed agreement; it takes effect only once its own approval passes.
@Entity('rebate_recipient_change')
@Index('IDX_rebate_recipient_change_open', ['agreementUuid'], {
    unique: true,
    where: `"status" = 'approval'`,
})
export class RebateRecipientChange extends UuidEntity {
    constructor(input?: DeepPartial<RebateRecipientChange>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    agreementUuid!: string;

    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'varchar', default: 'approval' })
    status!: RecipientChangeStatus;
}
