import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Reference of the reasons a manager picks; the portal translates the code, the row carries no label.
@Entity()
@Index('IDX_partner_lifecycle_reason_code', ['code'], { unique: true })
export class PartnerLifecycleReason extends UuidEntity {
    constructor(input?: DeepPartial<PartnerLifecycleReason>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    code!: string;

    // The business name Work shows to the assignee of a follow-up task; the portal translates the code itself.
    @Column({ type: 'varchar', default: '' })
    title!: string;

    @Column({ type: 'int', default: 0 })
    sortOrder!: number;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;
}
