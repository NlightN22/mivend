import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The month of an agreement whose accrual report was sent to the client; one row per agreement and month, so a repeat run sends nothing twice.
@Entity('rebate_accrual_report_notice')
@Index('IDX_rebate_accrual_report_notice_month', ['agreementUuid', 'month'], { unique: true })
export class RebateAccrualReportNotice extends UuidEntity {
    constructor(input?: DeepPartial<RebateAccrualReportNotice>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    agreementUuid!: string;

    // YYYY-MM.
    @Column({ type: 'varchar', length: 7 })
    month!: string;

    @Column({ type: 'int' })
    recipients!: number;

    @Column({ type: 'timestamp' })
    sentAt!: Date;
}
