import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One covered contract of an agreement; each needs its own signed document. Changes only while the agreement is a draft.
@Entity('rebate_agreement_contract')
@Index('IDX_rebate_agreement_contract_pair', ['agreementUuid', 'contractId'], { unique: true })
export class RebateAgreementContract extends UuidEntity {
    constructor(input?: DeepPartial<RebateAgreementContract>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    agreementUuid!: string;

    @Column({ type: 'int' })
    contractId!: number;

    // The day a terminated contract without a term was first seen as ended; kept across ERP re-sends.
    @Column({ type: 'date', nullable: true })
    endedOn!: string | null;
}
