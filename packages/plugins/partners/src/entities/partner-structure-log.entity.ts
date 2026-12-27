import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Check, Column, Entity } from 'typeorm';

export interface StructureLogDetails {
    creditLimitFrom?: string | null;
    creditLimitTo?: string | null;
    creditTermDaysFrom?: number | null;
    creditTermDaysTo?: number | null;
    ownerFromAdministratorId?: string | null;
    ownerToAdministratorId?: string | null;
    priceTypeFromId?: string | null;
    priceTypeToId?: string | null;
}

export const STRUCTURE_OPERATIONS = [
    'move',
    'split',
    'merge',
    'review-resolve',
    'populate',
    'populate-rollback',
    'populate-sync',
    'credit-init',
    'credit-change',
    'close-inactive',
    'retire-empty',
    'reactivate-linked',
    'owner-change',
    'price-type-change',
] as const;

// An audit record read by id and partner, never quoted by people, so it has a uuid and no document number.
@Entity()
@Check(
    'CHK_partner_structure_log_operation',
    `"operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync', 'credit-init', 'credit-change', 'close-inactive', 'retire-empty', 'reactivate-linked', 'owner-change', 'price-type-change')`,
)
export class PartnerStructureLog extends UuidEntity {
    constructor(input?: DeepPartial<PartnerStructureLog>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    operation!: string;

    @Column({ type: 'text' })
    reason!: string;

    @Column({ type: 'varchar', nullable: true })
    actorAdministratorId!: string | null;

    @Column({ type: 'date' })
    effectiveDate!: string;

    @Column({ type: 'int', array: true })
    partnerIds!: number[];

    @Column({ type: 'int', array: true })
    counterpartyIds!: number[];

    @Column({ type: 'jsonb', nullable: true })
    details!: StructureLogDetails | null;
}
