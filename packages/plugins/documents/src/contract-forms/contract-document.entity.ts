import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { SettlementActDetails } from './settlement-act-details';

export type SettlementOutcome = 'write_off' | 'carry_over' | 'return';
export type SettlementActState = 'pending' | 'approved' | 'voided' | 'cancelled';

// One printed contract form; the stored PDF is what is shown later, never a new render of a newer template.
@Entity('contract_document')
@Index('IDX_contract_document_contract', ['contractId', 'issuedAt'])
export class ContractDocument extends UuidEntity {
    constructor(input?: DeepPartial<ContractDocument>) {
        super(input);
    }

    @Column({ type: 'int' })
    contractId!: number;

    @Column({ type: 'varchar' })
    templateKind!: string;

    @Column({ type: 'varchar' })
    number!: string;

    // The contract change a supplementary agreement was printed for.
    @Column({ type: 'int', nullable: true })
    amendmentId!: number | null;

    // The confirmed contract file a registration sheet was issued for; one sheet per file.
    @Index('UQ_contract_document_source_file', {
        unique: true,
        where: '"sourceFileUuid" IS NOT NULL',
    })
    @Column({ type: 'uuid', nullable: true })
    sourceFileUuid!: string | null;

    // Key of the PDF in the private files bucket.
    @Column({ type: 'varchar' })
    fileKey!: string;

    @Column({ type: 'timestamp' })
    issuedAt!: Date;

    @Column({ type: 'varchar' })
    issuedByName!: string;

    // What was printed: the body language and the SHA-256 of the body and of the issued PDF; null only for prints before the QR.
    @Column({ type: 'varchar', nullable: true })
    language!: string | null;

    @Column({ type: 'varchar', length: 64, nullable: true })
    bodySha256!: string | null;
    @Column({ type: 'varchar', nullable: true })
    bodySource!: string | null;

    @Column({ type: 'varchar', length: 64, nullable: true })
    contentSha256!: string | null;

    // Equipment annex only: the terms that were printed, so the unrepaid part at the term end can be computed later.
    @Column({ type: 'varchar', nullable: true })
    annexValueMinor!: string | null;

    @Column({ type: 'varchar', nullable: true })
    annexWriteOffPercent!: string | null;

    @Column({ type: 'varchar', nullable: true })
    annexBrandId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    annexTermFrom!: string | null;

    @Column({ type: 'varchar', nullable: true })
    annexTermTo!: string | null;

    // The annex whose unrepaid part this annex carries; one follow-up per annex.
    @Index('UQ_contract_document_previous_annex', {
        unique: true,
        where: '"previousAnnexUuid" IS NOT NULL',
    })
    @Column({ type: 'uuid', nullable: true })
    previousAnnexUuid!: string | null;

    // Equipment annex: the outcome of the settlement act that settled it, when and by which act.
    @Column({ type: 'varchar', nullable: true })
    settlement!: SettlementOutcome | null;

    @Column({ type: 'timestamp', nullable: true })
    settledAt!: Date | null;

    @Column({ type: 'uuid', nullable: true })
    settledByActUuid!: string | null;

    // Equipment settlement act: the annex it settles (one live act per annex), its outcome and the returned equipment.
    @Index('UQ_contract_document_act_annex', {
        unique: true,
        where: `"actAnnexUuid" IS NOT NULL AND "actState" IN ('pending', 'approved')`,
    })
    @Column({ type: 'uuid', nullable: true })
    actAnnexUuid!: string | null;

    // Pending until the approval answers: approved settles the annex, voided (rejected) and cancelled (withdrawn) leave it open.
    @Column({ type: 'varchar', nullable: true })
    actState!: SettlementActState | null;

    @Column({ type: 'jsonb', nullable: true })
    actDetails!: SettlementActDetails | null;

    @Column({ type: 'varchar', nullable: true })
    actOutcome!: SettlementOutcome | null;

    @Column({ type: 'text', nullable: true })
    returnedEquipment!: string | null;
}
