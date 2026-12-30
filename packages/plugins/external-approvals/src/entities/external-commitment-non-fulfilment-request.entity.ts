import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalNonFulfilmentStatus = 'queued' | 'sent' | 'accepted' | 'completed' | 'failed';

// Outbox row of the one approval request of a commitment and its period; documentUuid is the approval documentId.
@Entity('external_commitment_non_fulfilment_request')
@Index('IDX_external_commitment_non_fulfilment_period', ['documentUuid', 'periodEnd'], {
    unique: true,
})
@Index('IDX_external_commitment_non_fulfilment_version', ['documentUuid', 'documentVersion'], {
    unique: true,
})
@Index('IDX_external_commitment_non_fulfilment_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent')`,
})
export class ExternalCommitmentNonFulfilmentRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalCommitmentNonFulfilmentRequest>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    documentUuid!: string;

    @Column({ type: 'date' })
    periodEnd!: string;

    @Column({ type: 'int' })
    documentVersion!: number;

    @Column({ type: 'jsonb' })
    requestBody!: Record<string, unknown>;

    @Column({ type: 'uuid' })
    idempotencyKey!: string;

    @Column({ type: 'varchar', default: 'queued' })
    status!: ExternalNonFulfilmentStatus;

    @Index('IDX_external_commitment_non_fulfilment_approval_id')
    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

    @Column({ type: 'int', nullable: true })
    httpStatus!: number | null;

    @Column({ type: 'text', nullable: true })
    lastError!: string | null;

    @Column({ type: 'int', default: 0 })
    retryCount!: number;

    @Column({ type: 'timestamptz', nullable: true })
    nextRetryAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    firstFailedAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    sentAt!: Date | null;

    // The recorded answer of the approval.
    @Column({ type: 'varchar', nullable: true })
    outcome!: string | null;

    // What the answer did to the linked special terms: frozen when filed, restored or ended by the result (#546).
    @Column({ type: 'varchar', nullable: true })
    freezeState!: 'frozen' | 'restored' | 'ended' | null;

    @Column({ type: 'text', nullable: true })
    decisionComment!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    completedAt!: Date | null;
}
