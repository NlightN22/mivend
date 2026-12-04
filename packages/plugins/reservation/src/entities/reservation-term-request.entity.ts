import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type {
    ReservationTermApplyOutcome,
    ReservationTermFailureCode,
    ReservationTermKind,
    ReservationTermStatus,
} from '../term/reservation-term.types';

// One manual reservation term sent to the approvals service; uuid and version are its documentId and documentVersion.
@Entity()
@Index('IDX_reservation_term_request_open', ['orderId'], {
    unique: true,
    where: `"status" = 'submitted'`,
})
export class ReservationTermRequest extends UuidEntity {
    constructor(input?: DeepPartial<ReservationTermRequest>) {
        super(input);
    }

    @Index()
    @Column({ type: 'varchar' })
    orderId!: string;

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar' })
    kind!: ReservationTermKind;

    @Column({ type: 'varchar', default: 'submitted' })
    status!: ReservationTermStatus;

    @Column({ type: 'int', default: 1 })
    version!: number;

    // Days added to the current end date; for a confirmation the typed days.
    @Column({ type: 'int' })
    requestedDays!: number;

    // Length after the change, counted from the order's first reserve.
    @Column({ type: 'int' })
    totalDays!: number;

    @Column({ type: 'timestamp', nullable: true })
    currentExpiresAt!: Date | null;

    // The new end of an extension; a confirmation counts its days from the approval.
    @Column({ type: 'timestamp', nullable: true })
    targetExpiresAt!: Date | null;

    @Column({ type: 'boolean' })
    prepaid!: boolean;

    @Column({ type: 'text', nullable: true })
    justification!: string | null;

    @Column({ type: 'varchar' })
    requestedByAdministratorId!: string;

    @Column({ type: 'varchar' })
    initiatorErpId!: string;

    // The approver's comment or the service's error text, shown as data.
    @Column({ type: 'text', nullable: true })
    statusReason!: string | null;

    @Column({ type: 'varchar', nullable: true })
    failureCode!: ReservationTermFailureCode | null;

    @Column({ type: 'varchar', nullable: true })
    applyOutcome!: ReservationTermApplyOutcome | null;

    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    decidedAt!: Date | null;
}
